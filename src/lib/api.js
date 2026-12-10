let csrfToken = null;

export const apiConfigured = true;

async function parseError(response) {
  try {
    const body = await response.json();
    return body.error || response.statusText || 'Request failed';
  } catch {
    return response.statusText || 'Request failed';
  }
}

export async function apiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.csrf && csrfToken) headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(path, {
    credentials: 'include',
    ...options,
    headers,
    body: options.body && typeof options.body === 'object' && !(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer)
      ? JSON.stringify(options.body)
      : options.body
  });
  if (!response.ok) throw new Error(await parseError(response));
  if (response.status === 204) return null;
  return response.json();
}

export function getCsrf() {
  return csrfToken;
}

export function setCsrf(token) {
  csrfToken = token || null;
}

export async function getSession() {
  const data = await apiRequest('/api/admin/session');
  if (data?.csrf) csrfToken = data.csrf;
  return data;
}

export async function loginAdmin(username, password) {
  const data = await apiRequest('/api/admin/login', {
    method: 'POST',
    body: { username, password }
  });
  if (data?.csrf) csrfToken = data.csrf;
  return data;
}

export async function logoutAdmin() {
  try {
    await apiRequest('/api/admin/logout', { method: 'POST', csrf: true, body: {} });
  } finally {
    csrfToken = null;
  }
}

export async function loadAnalyticsRows() {
  const data = await apiRequest('/api/admin/analytics');
  return data.rows || [];
}

export async function clearAnalyticsHistory() {
  return apiRequest('/api/admin/analytics', { method: 'DELETE', csrf: true });
}

export async function trackVisitor(visitorId, pagePath) {
  return apiRequest('/api/analytics', {
    method: 'POST',
    body: { visitorId, pagePath }
  });
}
