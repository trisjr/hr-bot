import type { ApiError } from '@hr-bot/contract';

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, credentials: 'same-origin' });
  if (res.status === 401) {
    window.location.assign('/auth/login?returnTo=' + encodeURIComponent(window.location.pathname + window.location.search));
    // Trang sắp rời đi: giữ promise treo để caller không render trạng thái lỗi.
    return new Promise<T>(() => undefined);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as Partial<ApiError> | null;
    throw new Error(typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string): Promise<T> => request<T>(path, {}),
  post: <T>(path: string, body: unknown): Promise<T> =>
    request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
};
