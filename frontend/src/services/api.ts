export interface ApiResponse<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
}

export interface ApiError {
  message: string;
  statusCode?: number;
  errors?: Record<string, string>;
}

export const API_BASE_URL: string =
  (import.meta as any).env?.VITE_API_BASE_URL || '/api/v1';

/**
 * Resolves a backend API path or relative media URL (e.g. '/api/v1/documents/download/5'
 * or '/documents/download/5') against VITE_API_BASE_URL so both same-origin reverse proxies
 * and split-domain live deployments work without code changes.
 */
export function resolveApiUrl(pathOrUrl?: string | null): string {
  if (!pathOrUrl) return '';
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;

  const base = API_BASE_URL.replace(/\/+$/, '');
  const baseOrigin = /^https?:\/\//i.test(base) ? new URL(base).origin : '';

  if (pathOrUrl.startsWith('/api/v1')) {
    const subPath = pathOrUrl.slice('/api/v1'.length);
    return `${base}${subPath}`;
  }
  if (pathOrUrl.startsWith('/api/')) {
    return baseOrigin ? `${baseOrigin}${pathOrUrl}` : pathOrUrl;
  }
  if (pathOrUrl.startsWith('/')) {
    return `${base}${pathOrUrl}`;
  }
  return `${base}/${pathOrUrl}`;
}

export async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem('hop_token');
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type');
  let data: any = null;

  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const errorMsg = data?.message || response.statusText || 'Request failed';
    const error: ApiError = {
      message: errorMsg,
      statusCode: response.status,
      errors: data?.data || undefined,
    };
    throw error;
  }

  return (data?.data !== undefined ? data.data : data) as T;
}
