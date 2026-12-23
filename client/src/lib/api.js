const RAW_API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

export const API_BASE_URL = RAW_API_URL;

export function getWsUrl(matchId = 'demo', since = null) {
  const wsBase = RAW_API_URL.replace(/^http/i, 'ws');
  const params = new URLSearchParams({ matchId });
  if (since !== null && since !== undefined && !Number.isNaN(Number(since))) {
    params.set('since', String(since));
  }
  return `${wsBase}/ws?${params.toString()}`;
}

export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${RAW_API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}