import { createApiClient, type AuthSessionTokens } from '@essprout/api-client';
import type { AuthUser } from '@essprout/types';

function normalizeApiUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '/api/v1';
  if (/\/api\/v\d+$/i.test(trimmed)) return trimmed;
  return `${trimmed}/api/v1`;
}

export const API_URL = normalizeApiUrl(import.meta.env.VITE_API_URL);
const STORAGE_KEY = 'essprout_candidate_session';

export function getSession(): AuthSessionTokens | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthSessionTokens) : null;
  } catch {
    return null;
  }
}

export function setSession(session: AuthSessionTokens): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function getStoredUser(): AuthUser | null {
  return getSession()?.user ?? null;
}

export const candidateApi = createApiClient({
  baseURL: API_URL,
  getToken: () => getSession()?.accessToken ?? null,
  getRefreshToken: () => getSession()?.refreshToken ?? null,
  onTokensRefreshed: (tokens) => {
    const current = getSession();
    if (current) {
      setSession({ ...current, ...tokens });
    }
  },
  onAuthFailure: () => {
    clearSession();
  },
});
