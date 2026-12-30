// Tiny app-wide store (no extra dependency): config, queue counts, connectivity and sync status.
import { useSyncExternalStore } from 'react';
import type { Config } from './config';

export type AppState = {
  config: Config | null;
  pending: number;
  errors: number;
  moneyPending: number; // the part of pending and errors that is sales, purchases and owner money
  moneyErrors: number;
  online: boolean | null; // null = not known yet
  syncing: boolean;
  sendingId: string | null; // round or money entry currently in flight (not editable meanwhile)
  syncIssue: string | null; // problem that stops all sending (no settings, bad token, …)
  lastSyncAt: string | null;
  queueVersion: number; // bumps on every queue change, so lists reload
};

let state: AppState = {
  config: null,
  pending: 0,
  errors: 0,
  moneyPending: 0,
  moneyErrors: 0,
  online: null,
  syncing: false,
  sendingId: null,
  syncIssue: null,
  lastSyncAt: null,
  queueVersion: 0,
};

const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useAppState<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}
