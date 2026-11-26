import { publishDataChange } from './updates';
const apiOrigin = (import.meta.env.VITE_API_ORIGIN || import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, message: string, public errors: { field: string; message: string }[] = []) {
    super(message);
  }
}

export async function api<T>(path: string, { timeoutMs = 12000, ...options }: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${apiOrigin}/api${path}`, {
      ...options,
      credentials: 'include',
      signal: controller.signal,
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
    const data = response.status === 204 ? undefined : await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('shinrai:session-expired'));
      throw new ApiError(response.status, data?.message || 'The service is unavailable. Please try again.', data?.errors);
    }
    if (response.status !== 204 && data === null) {
      throw new ApiError(502, 'The API returned an unexpected response. Check that the backend is running.');
    }
    if (options.method && !['GET', 'HEAD'].includes(options.method.toUpperCase()) && !path.startsWith('/auth/')) publishDataChange();
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, 'Cannot reach the Campus Helpdesk server. Check that the server is running, then try again.');
  } finally {
    window.clearTimeout(timeout);
  }
}
