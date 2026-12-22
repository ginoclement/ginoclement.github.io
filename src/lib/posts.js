// Published blog posts, known at build time (plugins/blog.js), so links to a
// post can wait until it's live instead of pointing at a 404.
const PUBLISHED = new Set(__BLOG_PUBLISHED__);

export function postPublished(slug) {
  return PUBLISHED.has(slug);
}

/** False for links to an unpublished blog post on this site. */
export function linkIsLive(url) {
  const m = /^(?:https?:\/\/(?:www\.)?ginoclement\.com)?\/blog\/([a-z0-9-]+)\/?$/.exec(url);
  return !m || m[1] === 'tags' || m[1] === 'series' || PUBLISHED.has(m[1]);
}
