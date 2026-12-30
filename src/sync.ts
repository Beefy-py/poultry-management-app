// Sends queued rounds, then money entries, oldest first, one at a time.
// Safe to retry at any point: each keeps its id forever and the server ignores an id it already has
// (answers "duplicate": true, which counts as sent). If the app is killed mid-send, it is still
// "pending" and simply goes again on the next start.
import { AppState as RNAppState } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { NoAnswerError, OldBackendError, postEntry, postRound, type PostResult, RejectedError } from './api';
import { refreshConfig, updateUnpaid } from './config';
import * as db from './db';
import { type Credentials, getCredentials } from './settings';
import { getState, setState } from './store';

const BACKOFF_MS = [5_000, 15_000, 30_000, 60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000]; // last value repeats

let running = false;
let failedRuns = 0; // failed runs in a row, sets the wait before the next automatic try
let rerun = false;
let rerunForce = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export async function refreshCounts(): Promise<void> {
  const c = await db.queueCounts();
  setState({ ...c, queueVersion: getState().queueVersion + 1 });
}

function isOnline(s: NetInfoState): boolean {
  // isInternetReachable is null while unknown; only a clear "false" counts as offline
  return s.isConnected !== false && s.isInternetReachable !== false;
}

/** How the loop below handles one kind of queued thing. */
type Queue = {
  ids: () => Promise<string[]>;
  /** Sends one and stores the answer. Does nothing when it was deleted in the meantime. */
  send: (creds: Credentials, id: string) => Promise<void>;
  /** The server refused it; it can be changed and sent again. */
  refused: (id: string, error: string) => Promise<void>;
  /** It stays waiting. answered: the server certainly stored nothing on this try. */
  later: (id: string, error: string, answered: boolean) => Promise<void>;
};

const statusOf = (r: PostResult) => r.status || (r.duplicate ? 'Already stored' : 'Stored, waiting to be processed');

const rounds: Queue = {
  ids: db.pendingIds,
  send: async (creds, id) => {
    const r = await db.getRound(id);
    if (r?.state !== 'pending') return;
    const res = await postRound(creds, r.payload);
    await db.markSent(id, statusOf(res), /^ERROR/i.test(res.status));
  },
  refused: db.markRejected,
  later: db.markRetry,
};

let maybeBefore = false; // had an earlier try of the entry in flight already gone without an answer?
const entries: Queue = {
  ids: db.pendingEntryIds,
  send: async (creds, id) => {
    const r = await db.takeEntry(id);
    if (!r) return;
    maybeBefore = r.maybeStored;
    const res = await postEntry(creds, r.payload);
    await db.markEntrySent(id, statusOf(res), /^ERROR/i.test(res.status));
    if (res.unpaid) await updateUnpaid(getState().config, res.unpaid).catch(() => {});
  },
  refused: db.markEntryRejected,
  later: (id, error, answered) => db.markEntryRetry(id, error, answered ? maybeBefore : true),
};

/**
 * Sends everything that waits, oldest first. force = also try when the server refused the token earlier ("Send now").
 * Never throws; problems end up on the rounds (lastError) or in store.syncIssue.
 */
export async function syncNow(force = false): Promise<void> {
  if (running) {
    rerun = true;
    rerunForce = rerunForce || force;
    return;
  }
  running = true;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  let retry = false; // stays false when offline or misconfigured: a timer can't fix that
  setState({ syncing: true });
  try {
    // A bad token stops automatic sending until settings change or "Send now" is pressed.
    if (!force && getState().syncIssue?.startsWith('Server refused')) return;

    const creds = await getCredentials();
    if (!creds) {
      setState({ syncIssue: 'URL and token not set (Settings)' });
      return;
    }
    const net = await NetInfo.fetch();
    if (!isOnline(net)) return;

    setState({ syncIssue: null });
    all: for (const q of [rounds, entries]) {
      for (const id of await q.ids()) {
        setState({ sendingId: id }); // locks editing before the payload is read
        try {
          await q.send(creds, id);
        } catch (e) {
          if (e instanceof RejectedError) {
            if (e.isBadToken) {
              // Not this entry's fault: keep it waiting and stop until the token is fixed.
              await q.later(id, `Server: ${e.serverError}`, true);
              setState({ syncIssue: `Server refused the token. Check Settings.` });
              retry = false;
              break all;
            }
            await q.refused(id, `Server: ${e.serverError}`);
          } else {
            await q.later(id, String((e as Error)?.message ?? e), e instanceof OldBackendError);
            retry = true;
            if (e instanceof NoAnswerError) break all; // the network is down; the rest would fail the same way
          }
        } finally {
          setState({ sendingId: null });
          await refreshCounts();
        }
      }
    }
    setState({ lastSyncAt: new Date().toISOString() });
  } catch (e) {
    console.warn('sync failed', e);
  } finally {
    running = false;
    setState({ syncing: false, sendingId: null });
    await refreshCounts().catch(() => {});
    if (rerun) {
      const f = rerunForce;
      rerun = false;
      rerunForce = false;
      void syncNow(f);
    } else if (retry && !running) {
      retryTimer = setTimeout(() => void syncNow(), BACKOFF_MS[Math.min(failedRuns, BACKOFF_MS.length - 1)]);
      failedRuns += 1;
    } else {
      failedRuns = 0;
    }
  }
}

let started = false;

/** Wires up the triggers: app start, back to foreground, network comes back. Call once. */
export function startSync(): () => void {
  if (started) return () => {};
  started = true;

  const netSub = NetInfo.addEventListener((s) => {
    const online = isOnline(s);
    const was = getState().online;
    setState({ online });
    if (online && was !== true) {
      void syncNow();
      void refreshConfig().catch(() => {});
    }
  });

  let last: string | null | undefined = RNAppState.currentState;
  const appSub = RNAppState.addEventListener('change', (next) => {
    if (last !== 'active' && next === 'active') void syncNow();
    last = next;
  });

  void refreshCounts().then(() => syncNow());

  return () => {
    netSub();
    appSub.remove();
    if (retryTimer) clearTimeout(retryTimer);
    started = false;
  };
}
