# hypegame-ci

Public CI shell and promo page for **https://www.playhypegames.com**.

No game source lives here. The game itself is built and served by the
`WraithN/play-hype-games` repository on Render. This repository only does two
things:

1. Publishes a small static intro page to GitHub Pages.
2. Owns the production release: it checks out the game source read-only, runs a
   syntax check and a boot smoke test, and only then calls Render's deploy hook.

That split is the point. The game repository cannot deploy itself any more, so a
bad commit cannot reach production just because it landed on `main`.

## What is here

```
site/                     the intro page published to GitHub Pages
  index.html
  styles.css
  robots.txt
  assets/                 pad render, screenshot, OG card, favicons, font
tools/
  check-site.mjs          link/tag check used by the Pages workflow
  serve.mjs               local preview server for site/
  og.html                 source of the 1200x630 social card
.github/workflows/
  pages.yml               builds and deploys site/ to GitHub Pages
  deploy.yml              checks the game source, then triggers Render
state/deployed.json       last commit this repository released (written by CI)
```

## The two pipelines

### Pages (`pages.yml`)

Runs on pushes that touch `site/**`, and on demand. It runs
`node tools/check-site.mjs`, uploads the folder as a Pages artifact, and lets
`actions/deploy-pages` publish it. Nothing is built: the page is a single HTML
file, one stylesheet and a handful of images.

The page is deliberately **noindex**. It is a front door for people, not a
second copy of the game site fighting it in search results. Its canonical points
at `https://www.playhypegames.com/`.

### Release (`deploy.yml`)

`workflow_dispatch` releases on demand. A scheduled run every 20 minutes
releases only when the game repository's `main` moved since
`state/deployed.json` was last written, so a push still ships without the source
repository publishing anything.

Each run:

1. resolves `SOURCE_REPO@ref` to a commit,
2. checks out that commit into `src/` (read-only, no persisted credentials),
3. runs `node --check` on every JavaScript file,
4. boots `node server.js` and asserts that `/`, `/daily-puzzle`, `/nonogram`,
   `/nonogram/solver`, `/rarepop/daily`, `/category/puzzle-games`,
   `/sitemap.xml` and `/robots.txt` all answer 200,
5. `POST`s the Render deploy hook,
6. records the released commit in `state/deployed.json`.

A failed check means no deploy. The deploy hook is never called before the smoke
test passes.

## Configuration

Repository secret:

| name | value |
| --- | --- |
| `RENDER_DEPLOY_HOOK_URL` | Render → service → Settings → Deploy Hook (keep it secret, it can deploy) |

Repository variable (optional):

| name | default |
| --- | --- |
| `SOURCE_REPO` | `WraithN/play-hype-games` |

Pages must be switched to **GitHub Actions** as its source
(Settings → Pages → Build and deployment → Source: GitHub Actions). The workflow
publishes to the project path, so asset URLs stay relative.

## Render side

Render's auto-deploy is off (`render.yaml` → `autoDeploy: false`) so the service
never deploys straight from the game repository. Two things must be true:

- the deploy hook used by `deploy.yml` exists and its URL is stored in the
  `RENDER_DEPLOY_HOOK_URL` secret,
- auto-deploy stays disabled on the service, including for the branch.

Releases then go: commit to `play-hype-games` → this repository's checks pass →
deploy hook → Render builds.

## Local preview

```sh
node tools/serve.mjs          # http://127.0.0.1:4300
node tools/check-site.mjs     # same checks the Pages workflow runs
```

`tools/og.html` is the design source for `site/assets/og.jpg`. It is 1200×630;
render it in a browser and export that box if the card ever needs updating.

## Notes

- Keep secrets out of the repository and out of workflow files, logs and issues.
- Do not add a `pull_request` trigger to `deploy.yml`; the deploy hook must only
  run from code that passed the checks on a trusted ref.
- The promo page sets no cookies and runs no analytics. Keep it that way.
