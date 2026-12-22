// Backend URL and token, kept in SecureStore (Android Keystore-backed).
import * as SecureStore from 'expo-secure-store';

export type Credentials = { url: string; token: string };

const URL_KEY = 'backend_url';
const TOKEN_KEY = 'backend_token';

export async function getCredentials(): Promise<Credentials | null> {
  const [url, token] = await Promise.all([SecureStore.getItemAsync(URL_KEY), SecureStore.getItemAsync(TOKEN_KEY)]);
  if (!url || !token) return null;
  return { url, token };
}

export async function saveCredentials(c: Credentials): Promise<void> {
  await SecureStore.setItemAsync(URL_KEY, c.url.trim());
  await SecureStore.setItemAsync(TOKEN_KEY, c.token.trim());
}

export function validateUrl(url: string): string | null {
  const u = url.trim();
  if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u)) return 'URL should start with https://script.google.com/macros/s/…';
  if (!/\/exec$/.test(u)) return 'URL should end with /exec (not /dev)';
  return null;
}
