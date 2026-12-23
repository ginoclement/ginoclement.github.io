# Blog post format (ginoclement.com)

Instructions for writing a post, by hand or by an AI agent. Posts are
Markdown files in `posts/`, rendered by `plugins/blog.js` (shared code in
`src/blog/markdown.js`). They can also be written in the admin's Blog tab,
which saves the same file format to `posts/`.

## File

- Path: `posts/YYYY-MM-DD-slug.md`, e.g. `posts/2026-12-23-merlot-crush-day.md`.
- The slug is lowercase letters, digits and hyphens only, starts with a letter
  or digit, and becomes the URL: `/blog/merlot-crush-day/`.
- `tags` and `series` are reserved and can't be used as slugs.

## Front matter

The file starts with a block between two `---` lines. Each line is
`key: value` on **one line**. It is not full YAML: no nesting, no multi-line
values, no comments.

```markdown
---
title: Crush day: a literal ton of Merlot
description: What it takes to turn 2,200 lbs of grapes into must in one afternoon.
tags: winemaking, merlot
series: Merlot 2026
seriesDescription: From crush to bottle, one ton of grapes at a time.
draft: true
---
```

| Key | Required | Notes |
| --- | --- | --- |
| `title` | yes | Shown as the page title and in lists. Colons are fine. |
| `description` | recommended | One sentence for the blog index and link previews. |
| `date` | no | `YYYY-MM-DD`. Defaults to the date in the file name. |
| `tags` | no | Comma-separated (`a, b`) or `[a, b]`. Lowercase topic words; each tag gets a page at `/blog/tags/<tag>/`. |
| `series` | no | Same exact name on every part of a multi-post story. Parts are ordered by `date`, oldest first, and get "Part N of M" navigation. |
| `seriesDescription` | no | One-line intro for the series page. Set it on any one part. |
| `draft` | no | `true` keeps the post off the live site. **Agents should always write `draft: true`**; Gino publishes. |

## Body

GitHub-flavored Markdown, starting right after the front matter.

- **Headings:** start at `##`. The title is already the page's `#` heading.
  Headings become linkable anchors.
- **First paragraph:** plain prose. It gets a decorative drop cap, so don't
  open with a heading, list, image or code block.
- **Code:** fenced blocks with a language (` ```bash `, ` ```js `). Readers get
  a copy button.
- **Diagrams:** ` ```mermaid ` blocks (`flowchart LR`, `sequenceDiagram`, …)
  render as diagrams themed to the post's accent color. Keep labels short;
  quote any label that contains parentheses, colons or slashes:
  `A["Pocket ID (passkeys)"]`.
- **Also supported:** tables, block quotes (styled as pull quotes), `---`
  rules, links, inline `code`, bold and italics.
- **Images:** `![alt text](https://…)` with an absolute URL or a site path.
  There's no image upload for posts yet, so the image must already be hosted
  somewhere. Always write meaningful alt text.
- Avoid raw HTML.
- Reading time and the post's accent color are worked out automatically.
  Don't write them.

## Content rules (Gino's site; these matter more than the format)

- **Voice:** first person, Gino's voice: direct and specific, not marketing.
  Short paragraphs.
- **Honesty:** describe what is actually true of his setup, including its gaps
  and trade-offs. Never overclaim ("everything", "every service", "fully").
  When unsure of a fact about his setup, leave a clearly marked
  `TODO(Gino): …` line rather than inventing it.
- **Privacy, never include:**
  - hostnames, domains of internal services, IP addresses, ports, VLANs, or
    anything that maps his network;
  - which specific apps still accept passwords, or which endpoints are
    internet-facing;
  - his phone number, home address or email address;
  - employer or client names, or work projects;
  - secrets (tokens, keys, passwords), even fake-looking ones.
- **No hard-coded counts that will change** (number of containers, diagrams,
  posts). Use words like "dozens" instead.
- **Length:** usually 600–1,500 words. Split longer stories into a `series`.

## What to hand back

The complete file, front matter included, and its file name:

````markdown
posts/2026-12-23-example-slug.md
---
title: …
description: …
tags: …
draft: true
---

Opening paragraph…

## First section
…
````

To add it: paste the body into the admin's Blog tab (**+ New**, fill in the
fields, paste the Markdown into the editor), or commit the file to `posts/`.
Preview it, then **Publish**.
