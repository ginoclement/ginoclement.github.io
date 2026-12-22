import {API_BASE_URL, encodePhotoPath} from '../config.js';

class AuthError extends Error {
  constructor(reason) {
    super(`sign-in rejected: ${reason}`);
    this.reason = reason;
  }
}

async function request(token, method, path, {body, headers} = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {authorization: `Bearer ${token}`, ...headers},
    body
  });
  if (res.status === 401) {
    const detail = await res.json().catch(() => ({}));
    throw new AuthError(detail.reason ?? 'unknown');
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.error ?? `${method} ${path} failed (${res.status})`);
  }
  return res.json();
}

export const api = {
  AuthError,
  listPhotos: (token) => request(token, 'GET', '/api/photos'),
  sync: (token) => request(token, 'POST', '/api/sync'),
  upload: (token, name, file, meta) =>
    request(token, 'PUT', `/api/photos/${encodePhotoPath(name)}`, {
      body: file,
      headers: {
        'content-type': file.type || 'image/jpeg',
        'x-photo-meta': JSON.stringify(meta)
      }
    }),
  uploadThumb: (token, name, blob) =>
    request(token, 'PUT', `/api/photos/${encodePhotoPath(name)}?thumb=1`, {
      body: blob,
      headers: {'content-type': blob.type || 'image/jpeg'}
    }),
  update: (token, name, patch) =>
    request(token, 'PATCH', `/api/photos/${encodePhotoPath(name)}`, {
      body: JSON.stringify(patch),
      headers: {'content-type': 'application/json'}
    }),
  remove: (token, name) =>
    request(token, 'DELETE', `/api/photos/${encodePhotoPath(name)}`),
  listMessages: (token) => request(token, 'GET', '/api/messages'),
  deleteMessage: (token, id) => request(token, 'DELETE', `/api/messages/${id}`),
  listPosts: (token) => request(token, 'GET', '/api/posts'),
  savePost: (token, post) =>
    request(token, 'PUT', '/api/posts', {
      body: JSON.stringify(post),
      headers: {'content-type': 'application/json'}
    }),
  deletePost: (token, post) =>
    request(token, 'DELETE', '/api/posts', {
      body: JSON.stringify(post),
      headers: {'content-type': 'application/json'}
    }),
  listLinks: (token) => request(token, 'GET', '/api/links/all'),
  saveLinks: (token, links) =>
    request(token, 'PUT', '/api/links', {
      body: JSON.stringify({links}),
      headers: {'content-type': 'application/json'}
    }),
  savePaths: (token, paths) =>
    request(token, 'PUT', '/api/paths', {
      body: JSON.stringify({paths}),
      headers: {'content-type': 'application/json'}
    }),
  saveSettings: (token, views, faceStyle) =>
    request(token, 'PUT', '/api/settings', {
      body: JSON.stringify({views, faceStyle}),
      headers: {'content-type': 'application/json'}
    }),
  uploadFace: (token, slug, blob) =>
    request(token, 'PUT', `/api/faces/${slug}`, {
      body: blob,
      headers: {'content-type': blob.type || 'image/jpeg'}
    }),
  removeFace: (token, slug) => request(token, 'DELETE', `/api/faces/${slug}`)
};
