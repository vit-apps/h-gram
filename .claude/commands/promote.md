---
description: Promote the approved preview build of h-gram to the live site
---

Only proceed if the user has explicitly approved the current preview **in this conversation**. If not, ask them first and stop.

1. Check `docs/preview/version.json` and tell the user which commit is being promoted.
2. Run `npm run promote`. It copies `docs/preview/` to the `docs/` root and keeps `docs/guide/`, `docs/preview/` and `.nojekyll`.
3. Commit `release: promote <commit> to live` and push to `origin main`.
4. Wait for the GitHub Pages deploy (`gh api repos/vit-apps/h-gram/pages/builds/latest`), then load `https://vit-apps.github.io/h-gram/` with the Playwright tools and confirm the game boots with no Latin text.
5. Add a short line to `design/decisions/RELEASES.md`: date, commit, and what was promoted.
