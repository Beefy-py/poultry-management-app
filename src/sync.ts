// Sends queued rounds to the server, oldest first, one at a time.
// Safe to retry at any point: a round keeps its id forever and the server ignores an id it already has
// (answers "duplicate": true, which counts as sent). If the app is killed mid-send, the round is still
// "pending" and simply goes again on the next start.
import { AppState as RNAppState } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { NoAnswerError, postRound, RejectedError } from './api';
import { refreshConfig } from './config';
import * as db from './db';
import { getCredentials } from './settings';
import { getState, setState } from './store';

const BACKOFF_MS = [5_000, 15_000, 30_000, 60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000]; // last value repeats

let running = false;
let failedRuns = 0; // failed runs in a row, sets the wait before the next automatic try
let rerun = false;
let rerunForce = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export async function refreshCounts(): Promise<void> {
  const c = await db.queueCounts();
  setState({ pending: c.pending, errors: c.errors, queueVersion: getState().queueVersion + 1 });
}

function isOnline(s: NetInfoState): boolean {
  // isInternetReachable is null while unknown; only a clear "false" counts as offline
  return s.isConnected !== false && s.isInternetReachable !== false;
}

/**
 * Sends every waiting round, oldest first. force = also try when the server refused the token earlier ("Send now").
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
    for (const id of await db.pendingIds()) {
      setState({ sendingId: id }); // locks editing before the payload is read
      try {
        const r = await db.getRound(id);
        if (r?.state !== 'pending') continue; // deleted in the meantime
        try {
          const res = await postRound(creds, r.payload);
          const status = res.status || (res.duplicate ? 'Already stored' : 'Stored, waiting to be processed');
          await db.markSent(id, status, /^ERROR/i.test(res.status));
        } catch (e) {
          if (e instanceof RejectedError) {
            if (e.isBadToken) {
              // Not this round's fault: keep it pending and stop until the token is fixed.
              await db.markRetry(id, `Server: ${e.serverError}`);
              setState({ syncIssue: `Server refused the token. Check Settings.` });
              retry = false;
              break;
            }
            await db.markRejected(id, `Server: ${e.serverError}`);
          } else {
            await db.markRetry(id, String((e as Error)?.message ?? e));
            retry = true;
            if (e instanceof NoAnswerError) break; // the network is down; the rest would fail the same way
          }
        }
      } finally {
        setState({ sendingId: null });
        await refreshCounts();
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
