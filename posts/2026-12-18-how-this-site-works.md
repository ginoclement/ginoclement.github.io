---
title: How this site works
description: A static gallery on GitHub Pages, a Cloudflare Worker, and an R2 bucket.
tags: meta, cloudflare
draft: true
---

This is a sample post — it's marked `draft: true`, so it only appears under
`npm run dev`. Edit it or delete it, and set `draft: false` (or remove the
line) to publish.

## The pieces

The site is static files on GitHub Pages. Photos and their metadata live in an
R2 bucket behind a small Cloudflare Worker, which the admin page talks to.

```mermaid
flowchart LR
  Browser -->|pages| GH[GitHub Pages]
  Browser -->|/api, /images| Worker[Cloudflare Worker]
  Admin[Admin page] -->|signed-in edits| Worker
  Worker --> R2[(R2 bucket)]
```

## Writing posts

Posts are Markdown files in `posts/`, named `YYYY-MM-DD-slug.md`:

| Front matter | Meaning |
| --- | --- |
| `title` | Post title |
| `description` | Summary for the index and link previews |
| `tags` | Comma-separated |
| `draft` | `true` keeps it out of production builds |

Push to `master` and the deploy workflow publishes them at `/blog/<slug>/`.
