# ginoclement.github.io

My personal site: an interactive 3D gallery of my photography. Each photo is a
dot placed in HSL color space by its dominant color (hue/saturation as polar
coordinates, lightness as height), rendered with [deck.gl](https://deck.gl).
Click a dot to view the photo. The Projects page (`/projects/`) showcases my apps and GitHub
repositories.

Built with Vite + React, deployed to GitHub Pages by the workflow in
`.github/workflows/deploy.yml` on every push to `master`.

## Architecture

```
GitHub Pages (this repo)           Cloudflare
┌──────────────────────┐           ┌─────────────────────────────┐
│ /            gallery │──fetch───▶│ Worker (worker/)            │
│ /admin.html  admin   │──OIDC────▶│  /api/gallery  public       │
└──────────────────────┘   API     │  /images/*     public       │
                                   │  /api/photos…  admin only   │
                                   │        │                    │
                                   │   R2 bucket (photos +       │
                                   │   _manifest.json metadata)  │
                                   └─────────────────────────────┘
```

- **Pages**: `/` (About, featured projects, photo teaser), `/photography/`
  (the color-space gallery, with a plain grid when WebGL is unavailable),
  `/projects/` and `/blog/`. Profile copy lives in
  `src/profile.js`; project screenshots in `public/previews/` come from
  `scripts/capture-previews.mjs`, and the share image from
  `scripts/render-share-image.mjs`.
- **Public page** loads the published gallery from the Worker
  (`/api/gallery`), falling back to the snapshot bundled in `src/images.json`.
- **Admin page** (`/admin.html`) is fronted by Google Sign-In (OIDC). The
  Worker verifies each request's ID token signature against Google's JWKS and
  only accepts allowlisted emails. From there you can upload photos
  (drag & drop), publish/unpublish, delete, and run the dominant-color
  K-Means analysis — the same algorithm as `generate/process.py`, ported to
  the browser in `src/admin/kmeans.js`.
- **Admin tabs**: *Photos* (the library), *Projects* (curated links and the
  GitHub repos shown at `/projects/`), and *Site* (overview, the fallback
  snapshot export, and configurable paths).
- **Paths** configured in the Site tab are short URLs like `/beer` that
  redirect elsewhere or show a placeholder. They're stored in the bucket as
  `_paths.json` and resolved client-side by `404.html`, which GitHub Pages
  serves for any path without a file. Real pages (and other repos published
  to Pages at `/<repo>/`) take precedence.
- **Photos** live at the root of an R2 bucket; metadata (dominant color,
  palette, published state) lives in `_manifest.json` in the same bucket.
  Files uploaded straight through the Cloudflare dashboard are adopted with
  the admin's "Sync bucket" button, then colored with "Analyze missing".

## Blog

Posts are Markdown files in `posts/`, named `YYYY-MM-DD-slug.md`, with
optional front matter (`title`, `description`, `tags`, `series`,
`seriesDescription`, `draft`). Tags get pages at `/blog/tags/<tag>/`. Posts
sharing a `series` form a story read oldest-first: each part shows "Part N of
M" with previous/next links, and the series gets `/blog/series/<slug>/`.
`plugins/blog.js` renders them at build time into real pages at
`/blog/<slug>/` plus an index at `/blog/` (generated into the gitignored
`blog/` folder). ` ```mermaid ` code blocks render as diagrams. Drafts show
only under `npm run dev`; push to `master` to publish.

The full format and content rules (handy for AI agents writing drafts) are
in `docs/blog-post-format.md`.

Posts can also be written in the admin's **Blog** tab, with a live preview
that uses the same renderer and styles. Saving commits the file to `posts/`
through the Worker (GitHub contents API), so posts stay in git and the
deploy workflow publishes them; run `git pull` before editing posts locally.
One-time setup: create a fine-grained GitHub token limited to this repo with
**Contents: Read and write**, then `cd worker && npx wrangler secret put
GITHUB_TOKEN` and `npx wrangler deploy`. Optional vars: `GITHUB_REPO`,
`GITHUB_BRANCH`, `POSTS_AUTHOR_NAME`, `POSTS_AUTHOR_EMAIL`.

## One-time setup

1. **R2 bucket** — in the Cloudflare dashboard create a bucket (default name
   `gino-photos`; adjust `worker/wrangler.toml` if different).

2. **Google OAuth client** — at
   [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials)
   create an *OAuth client ID* of type *Web application* with authorized
   JavaScript origins `https://ginoclement.github.io` and
   `http://localhost:5173`. Copy the client ID.

3. **Deploy the Worker**

   ```sh
   cd worker
   # set GOOGLE_CLIENT_ID in wrangler.toml (ALLOWED_EMAILS is already set)
   npx wrangler deploy
   ```

   Note the deployed URL, e.g. `https://gino-photos.<account>.workers.dev`.

4. **Repository variables** — in this repo's Settings → Secrets and
   variables → Actions → Variables, set:
   - `API_BASE_URL` = the Worker URL
   - `GOOGLE_CLIENT_ID` = the OAuth client ID

   Then re-run the deploy workflow. The Pages source (Settings → Pages) must
   be set to "GitHub Actions".

5. Open `https://ginoclement.github.io/admin.html`, sign in, hit
   **Sync bucket** to register anything you already uploaded, then
   **Analyze missing** and **Publish**.

## Analytics

Google Analytics 4 is added to every built page except the admin by
`plugins/analytics.js`, and only when the `GA_MEASUREMENT_ID` repository
variable (Settings → Secrets and variables → Actions → Variables) holds a
`G-...` ID; re-run the deploy after setting it. Visitors sending Global
Privacy Control or Do Not Track are not tracked. Custom events:
`generate_lead` (contact form sent) and `photo_view` (gallery view switch).

## Development

```sh
npm install
npm run dev      # site at http://localhost:5173, admin at /admin.html
npm run build    # production build in dist/

cd worker && npx wrangler dev   # run the API locally (uses a local R2 sim)
```

For local development against the API, create `.env.local`:

```
VITE_API_BASE_URL=http://localhost:8787
VITE_GOOGLE_CLIENT_ID=<client id>
```

## Regenerating color data offline

`generate/process.py` is the original offline version of the color analysis
(K-Means over pixels, dominant color = largest cluster):

```sh
cd generate
pip install -r requirements.txt
python process.py /path/to/photos --output ../src/images.json
```

The admin page's Site tab has an "Export images.json" button that downloads the published set in the same
format, which is how `src/images.json` (the bundled fallback) gets refreshed.
