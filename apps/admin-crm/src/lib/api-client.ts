import type { ApiErrorEnvelope } from '@gvya/shared-types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') ||
  'http://localhost:3000/api/v1';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type TokenProvider = (forceRefresh?: boolean) => Promise<string | null>;

let activeTokenProvider: TokenProvider = async () => null;
let unauthorizedHandler: (() => void) | null = null;

export function configureApiAuth(
  provider: TokenProvider,
  onUnauthorized?: () => void,
): void {
  activeTokenProvider = provider;
  unauthorizedHandler = onUnauthorized ?? null;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  headers?: Record<string, string>;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${API_BASE_URL}${normalizedPath}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const execute = async (forceRefresh: boolean): Promise<Response> => {
    const token = await activeTokenProvider(forceRefresh);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    };
    return fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let response = await execute(false);
  if (response.status === 401) {
    response = await execute(true);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let json: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    const env = json as Partial<ApiErrorEnvelope> | null;
    const msg =
      env?.error?.message ||
      (typeof (json as { message?: string | string[] } | null)?.message === 'string'
        ? (json as { message: string }).message
        : Array.isArray((json as { message?: string[] } | null)?.message)
          ? (json as { message: string[] }).message.join('; ')
          : `Request failed with HTTP ${response.status}`);
    const code = env?.error?.code || `HTTP_${response.status}`;
    throw new ApiError(msg, response.status, code, env?.error?.details);
  }

  return json as T;
}
