// Calls to the Google Apps Script web app. Apps Script answers with a 302 to script.googleusercontent.com;
// React Native's fetch (OkHttp) follows it (POST becomes GET on the redirect, which is what Apps Script expects)
// and we read JSON from the final response.
import { type Config, parseConfig, type UnpaidSale } from './config';
import type { EntryPayload } from './money';
import type { Credentials } from './settings';

export type RoundPayload = {
  id: string;
  submittedAt: string; // ISO 8601
  answers: Record<string, string | number | string[]>;
};

export type PostResult = { ok: true; id: string; status: string; duplicate: boolean };

/** Network trouble, timeouts, HTML instead of JSON, HTTP 5xx: worth retrying later with the same id. */
export class RetryableError extends Error {}
/** No answer at all, so other rounds would fail the same way right now. */
export class NoAnswerError extends RetryableError {}
/** The backend does not know money entries yet, so nothing was stored. */
export class OldBackendError extends RetryableError {}
/** The server answered { ok: false, error }. Retrying the same request will give the same answer. */
export class RejectedError extends Error {
  constructor(public serverError: string) {
    super(serverError);
  }
  get isBadToken(): boolean {
    return /token/i.test(this.serverError);
  }
}

const TIMEOUT_MS = 60_000; // Apps Script cold starts plus sheet work can take a while

async function requestJson(url: string, init?: RequestInit): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: 'follow', signal: ctrl.signal });
  } catch (e: any) {
    throw new NoAnswerError(e?.name === 'AbortError' ? 'Timed out' : `No connection (${e?.message ?? 'network error'})`);
  } finally {
    clearTimeout(timer);
  }
  let text: string;
  try {
    text = await res.text();
  } catch (e: any) {
    throw new NoAnswerError(`Connection dropped while reading (${e?.message ?? 'error'})`);
  }
  if (res.status >= 500) throw new RetryableError(`HTTP ${res.status}`);
  try {
    return JSON.parse(text);
  } catch {
    // Usually a Google sign-in or error page: deployment not set to "Anyone", or a /dev URL.
    const hint = /<html/i.test(text) ? ' (got a web page: check the deployment is "Anyone" and the URL ends in /exec)' : '';
    throw new RetryableError(`HTTP ${res.status}: not JSON${hint}`);
  }
}

export async function fetchConfig(c: Credentials): Promise<Config> {
  const sep = c.url.includes('?') ? '&' : '?';
  const url = `${c.url}${sep}action=config&token=${encodeURIComponent(c.token)}`;
  const body = await requestJson(url, { method: 'GET', headers: { Accept: 'application/json' } });
  if (body && body.ok === false) throw new RejectedError(String(body.error ?? 'unknown error'));
  return parseConfig(body);
}

export async function postRound(c: Credentials, round: RoundPayload): Promise<PostResult> {
  const body = await requestJson(c.url, {
    method: 'POST',
    // text/plain keeps it a "simple" request; Apps Script reads e.postData.contents
    headers: { 'Content-Type': 'text/plain;charset=utf-8', Accept: 'application/json' },
    body: JSON.stringify({ token: c.token, round }),
  });
  if (!body || typeof body !== 'object') throw new RetryableError('Empty answer');
  if (body.ok !== true) throw new RejectedError(String(body.error ?? 'unknown error'));
  return { ok: true, id: String(body.id ?? round.id), status: String(body.status ?? ''), duplicate: !!body.duplicate };
}

export async function postEntry(c: Credentials, entry: EntryPayload): Promise<PostResult & { unpaid?: UnpaidSale[] }> {
  const body = await requestJson(c.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8', Accept: 'application/json' },
    body: JSON.stringify({ token: c.token, entry }),
  });
  if (!body || typeof body !== 'object') throw new RetryableError('Empty answer');
  if (body.ok !== true) {
    if (body.error === 'round.id missing') throw new OldBackendError('The Apps Script is still the old version. Deploy the new one.');
    throw new RejectedError(String(body.error ?? 'unknown error'));
  }
  return {
    ok: true, id: String(body.id ?? entry.id), status: String(body.status ?? ''), duplicate: !!body.duplicate,
    unpaid: Array.isArray(body.unpaid) ? body.unpaid : undefined,
  };
}
