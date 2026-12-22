---
title: Passkey-only SSO for my homelab with Pocket ID and Traefik forward auth
description: How I put every self-hosted service behind passkey sign-in, where forward auth stops working, and what I'd still improve.
tags: identity, passkeys, self-hosting
draft: true
---

Everything I self-host sits behind one sign-in, and that sign-in has no password
field. The identity provider is [Pocket ID](https://github.com/pocket-id/pocket-id),
which only does passkeys, and [Traefik](https://traefik.io/) puts it in front of
every service. This post covers how the pieces fit, where the design deliberately
lets traffic around the proxy, and what I'd still change.

## Two ways an app can trust a sign-in

There are two patterns, and the platform uses both.

**Native OIDC.** The app is a relying party. It redirects to Pocket ID, gets an
authorization code back, exchanges it for tokens, and runs its own session. The
app knows exactly who the user is and can map groups to its own roles. This is
the better option whenever an app supports it.

**Forward auth.** The app knows nothing about identity. Traefik intercepts each
request and asks a small auth service, "is this request signed in?" If not, the
user is sent through the OIDC flow with Pocket ID; once they're back, the auth
service sets its own session cookie and Traefik lets requests through. That puts
SSO in front of apps that have no login at all, or only a weak built-in one.

```mermaid
sequenceDiagram
  participant B as Browser
  participant T as Traefik
  participant A as Forward-auth service
  participant P as Pocket ID
  participant S as App
  B->>T: GET app
  T->>A: Is this request signed in?
  A-->>T: 401, redirect to sign-in
  T-->>B: Redirect to Pocket ID
  B->>P: Sign in with passkey
  P-->>B: Redirect back with authorization code
  B->>A: Callback with code
  A->>P: Exchange code for tokens
  A-->>B: Set session cookie, redirect to app
  B->>T: GET app (with cookie)
  T->>A: Is this request signed in?
  A-->>T: 200, plus user headers
  T->>S: Forward request
```

The rule I follow: native OIDC where the app supports it, forward auth for
everything else. Forward auth only proves *someone* signed in; unless the app
reads the identity headers the auth service adds, every signed-in user looks the
same to it.

## Why some clients go around the proxy

Forward auth assumes a browser: something that can follow redirects, show a
passkey prompt and carry a cookie. Plenty of clients can't.

- **Mobile apps** for self-hosted services usually sign in to the service's own
  API with their own token or their own OIDC flow. Put a browser redirect in
  front of that API and the app just sees an HTML page where it expected JSON.
- **API clients, sync tools and webhooks** authenticate with tokens or keys and
  can't complete an interactive sign-in at all.

So those routes skip forward auth and rely on the app's own authentication
instead, ideally native OIDC against the same Pocket ID. That's a deliberate
trade-off, not an accident: those paths are only as strong as each app's own
auth, so I keep that list short and review it whenever I add a service.

## What I'd still improve

**Single logout.** Signing out of one app doesn't sign you out of the others.
Forward-auth sessions, native OIDC sessions and the Pocket ID session all expire
on their own schedules. Proper back-channel logout across every relying party
would close that gap; for now, short session lifetimes do most of the work.

**LAN exposure.** The SSO layer protects traffic that comes through Traefik.
Anything that can reach a service directly on the local network, without going
through the proxy, never sees it. Tightening that means binding services so
they're only reachable via the proxy and segmenting the network, so being
"inside" isn't the same as being trusted.

## Why passkeys only

Passkeys remove the password database, phishing and credential stuffing from the
threat model in one move, and since this is my own platform I don't have to
support a long tail of legacy users to do it. Recovery is the part to plan for:
more than one passkey registered per account, on more than one device.
