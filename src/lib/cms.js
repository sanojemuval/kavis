import { apiRequest, getCsrf } from './api';

const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const ALLOWED_MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime'];

export async function uploadMediaFile(file, path = 'uploads') {
  if (!file) throw new Error('Choose a file first.');
  if (!ALLOWED_MEDIA.includes(file.type)) {
    throw new Error(`Unsupported file type (${file.type || 'unknown'}). Supported: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV.`);
  }
  const max = file.type.startsWith('video/') ? 45 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > max) throw new Error(file.type.startsWith('video/') ? 'Video must be 45 MB or smaller.' : 'Image must be 10 MB or smaller.');
  const csrf = getCsrf();
  const response = await fetch(`/api/admin/upload?path=${encodeURIComponent(path)}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-File-Type': file.type,
      'X-Upload-Path': path,
      ...(csrf ? { 'X-CSRF-Token': csrf } : {})
    },
    body: file
  });
  if (!response.ok) {
    let message = 'Upload failed.';
    try { message = (await response.json()).error || message; } catch { /* keep default */ }
    throw new Error(message);
  }
  const data = await response.json();
  return data.url;
}

export async function loadPublicContent(fallback) {
  try {
    const data = await apiRequest('/api/content');
    return data && Object.keys(data).length ? data : fallback;
  } catch {
    return fallback;
  }
}

export async function loadAdminContent(fallback) {
  const data = await apiRequest('/api/admin/content');
  if (data?.csrf) {
    const { setCsrf } = await import('./api');
    setCsrf(data.csrf);
  }
  const content = data?.content && Object.keys(data.content).length ? data.content : fallback;
  return {
    ...content,
    messages: content.messages || []
  };
}

export async function publishAdminContent(content, deletedMessageIds = []) {
  const payload = {
    ...content,
    deletedMessageIds
  };
  const data = await apiRequest('/api/admin/content', {
    method: 'PUT',
    csrf: true,
    body: payload
  });
  const saved = data?.content || content;
  const { messages, ...publicContent } = saved;
  return publicContent;
}

export async function publishSettingsPatch(settingsPatch) {
  const current = await loadPublicContent({});
  const next = {
    ...current,
    settings: { ...(current.settings || {}), ...(settingsPatch || {}) }
  };
  const data = await apiRequest('/api/admin/content', {
    method: 'PUT',
    csrf: true,
    body: { ...next, messages: undefined, deletedMessageIds: [] }
  });
  return data?.content || next;
}

export async function submitContactMessage(payload) {
  await apiRequest('/api/messages', {
    method: 'POST',
    body: payload
  });
}

export async function changeAdminPassword(currentPassword, newPassword) {
  return apiRequest('/api/admin/password', {
    method: 'POST',
    csrf: true,
    body: { currentPassword, newPassword }
  });
}

export async function changeAdminUsername(currentPassword, newUsername) {
  return apiRequest('/api/admin/username', {
    method: 'POST',
    csrf: true,
    body: { currentPassword, newUsername }
  });
}

// Keep export for any leftover imports during migration.
export function requireApi() {
  return true;
}
