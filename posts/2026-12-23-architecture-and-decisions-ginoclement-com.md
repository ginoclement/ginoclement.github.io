---
title: Architecture and decisions behind ginoclement.com
description: A static site, a small Cloudflare Worker, and the identity and data decisions in between, each with its trade-off.
tags: architecture, identity, cloudflare
draft: true
---

<!--
  Drafted by the site agent from how the site is actually built. The facts are
  checked against the code; the reasons marked TODO(Gino) are yours to state.
  Remove this comment before publishing (it's hidden either way).
-->

A personal site is a small system, but it still has an identity layer, a data
layer and a handful of decisions that are easy to get subtly wrong. This is how
ginoclement.com is put together, written the way I'd write architecture
decision records at work: what I chose, why, and what it costs.

## The shape of it

The public site is static files on GitHub Pages. Anything that changes without a
rebuild (photos, project links, page settings, contact messages) lives in a
Cloudflare R2 bucket behind a small Cloudflare Worker. An admin page talks to the
same Worker, signed in with Google.

```mermaid
flowchart LR
  V[Visitor] --> P["GitHub Pages (static pages)"]
  V -->|public reads| W[Cloudflare Worker]
  A[Admin page] -->|"Google ID token"| W
  W --> R[(R2 bucket)]
  W -->|"commits posts"| G[GitHub repo]
  G -->|"build and deploy"| P
```

## Decision: static first, a Worker only where it earns its place

**Chose:** every page is pre-built HTML; the Worker only serves data that changes
independently of the code.

**Why:** static pages are fast, cheap, and have almost no attack surface. The
Worker is a single file of plain JavaScript with no framework, which matters when
it holds the only write path.

**Trade-off:** two deploy paths (GitHub Pages and the Worker) that can drift
apart. I hit exactly that: the site shipped a feature before the Worker that
backed it. Features that depend on the Worker now check for it and stay hidden
until it answers.

## Decision: OIDC ID tokens for the admin, verified at the edge

**Chose:** Google Sign-In on the admin page. The Worker verifies each request's
ID token itself: signature against Google's published keys, issuer, audience,
expiry, verified email, and an allowlist of accounts.

**Why:** TODO(Gino): why Google here rather than your own passkey-only IdP, e.g.
the site's admin lives outside your home platform and shouldn't depend on it.

**Trade-off:** the token sits in the browser's session storage, so the admin
page's defenses against injected scripts matter more than they would with an
HttpOnly cookie. A content security policy is on my list.

**What the edge taught me:** Google rotates its signing keys. The Worker cached
them for an hour, so a perfectly valid sign-in signed with a new key was
rejected, and the admin reported it as "session expired". Two fixes: when a token
names a key the Worker hasn't seen, refetch the key set (at most once a minute,
so junk tokens can't make it hammer Google), and return a reason with every
rejection so a failed sign-in never fails silently.

## Decision: blog posts live in git, even when written in the browser

**Chose:** posts are Markdown files in the repo. The admin's editor saves by
having the Worker commit the file through GitHub's API, using a fine-grained
token that can only write this one repository's contents.

**Why:** git gives history, review and portability for free, and there's no
second database to back up. The browser editor is just another way to make a
commit.

**Trade-off:** publishing waits for a site build, a minute or two rather than
instant. And the Worker now holds a credential that can change the site, which is
why its scope is one repository and one permission.

## Decision: hide data on the server, not in the UI

**Chose:** project links can be marked hidden, and the Worker leaves them out of
the public response entirely. The admin fetches the full list through a
signed-in endpoint.

**Why:** a link the page merely doesn't render is still sitting in the JSON for
anyone who looks. Filtering where the data leaves the server is the only version
of "hidden" that holds.

## Decision: a contact form instead of an email address

**Chose:** no email address anywhere on the site. Messages go into private
storage that only the admin can read.

**Why:** an address on a public page is a spam magnet and a permanent data point.
A form keeps the address private and lets me decide what to store.

**Trade-off:** spam handling becomes my problem. The form uses a hidden honeypot
field, a minimum fill time and a per-sender rate limit. The rate limit keys on a
truncated hash of the sender's IP address, so the address itself is never
stored. TODO(Gino): mention notifications if you add them; today messages wait
in the admin.

## Decision: analytics off by default, and opt-out respected

**Chose:** Google Analytics is only built in when a measurement ID is configured,
and visitors whose browser sends Global Privacy Control or Do Not Track never
load it.

**Why:** TODO(Gino): one or two sentences on why honoring those signals matters
to you as an identity and privacy person.

## What I'd still change

- A content security policy for the admin page, to shrink the blast radius of a
  stored token.
- Email notification for contact messages, ideally with a stronger bot check
  than a honeypot.
- TODO(Gino): anything else you'd want a reader to know is deliberately unfinished.
