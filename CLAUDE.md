# thewayagency-site &middot; repo conventions for AI assistants

The workspace `~/CLAUDE.md` covers cross-repo basics (build, deploy, after-
task steps). This file holds rules specific to this repo. Where the two
differ, the workspace file wins.

## Site code never runs on the host

The SAGE container can write this repo's live checkout and push to `main`, so
the build, test and merge code in this repo is untrusted on the operator's
host (security lap 2026-11/12, X-023). On the host:

- **Work in a worktree** (`~/twa-worktrees/<name>`), never in the live mount
  `~/thewayagency-site`. Every host git command on this repo uses
  `-c core.hooksPath=/dev/null` (the repo's `.githooks` are site-supplied code).
- **Build and test only in the sandbox**, which runs on a copy of the
  worktree with no network and copies nothing back:
  - `~/scripts/site-sandbox-run.sh <worktree> npm test`
  - `~/scripts/site-sandbox-run.sh <worktree> node scripts/build.js`
  - `~/scripts/site-sandbox-run.sh <worktree> node scripts/validate-build.js`
- **Merge only with** `~/scripts/site-safe-merge.sh <PR#> <approved-head-sha>`
  (host-only; it uses `gh` alone and refuses unless all 7 checks passed on
  that exact head).
- **Never** run this repo's own `scripts/gh-safe-merge.sh` (removed) on the host.
- **Never** run `scripts/admin.js` on the host (it builds and pushes from the
  checkout it runs in): edit content by hand in a worktree and build it in the
  sandbox.
- **Never** run any other site script, `npm` script or the test runner on the
  host directly: only through the sandbox line above.

CI (GitHub Actions) and Cloudflare Pages run the same build and tests on their
own runners; that is where they belong.

## Compliance pages: version + archive rule

When you change any of the six compliance pages:

- `src/pages/privacy.html`
- `src/pages/terms.html`
- `src/pages/disclosures.html`
- `src/pages/privacy-notice.html`
- `src/pages/ai-disclosure.html`
- `src/pages/information-security.html`

and the change is **substantive** (any wording, section, or policy change
beyond pure styling), you **must**:

1. **Bump the `Version` chip** on that page (for example, `2026.05` to
   `2026.06`). Format: `YYYY.MM` or `YYYY.MM.N` for multiple revisions in
   the same month.
2. **Set the `Updated` chip** on that page to today's date.
3. **Write the snapshot from a sandbox build.** The build's
   `scripts/snapshot-legal-pages.js` writes `legal-archive/<version>/`, but the
   sandbox copies nothing back, so save the built page from its output (one
   line per changed page; create the folder first with
   `mkdir -p <worktree>/legal-archive/<version>`):

   ```
   ~/scripts/site-sandbox-run.sh <worktree> sh -c 'node scripts/build.js >&2 && cat build/<page>.html' > <worktree>/legal-archive/<version>/<page>.html
   ```

   Check that the build passed (any failure leaves the file empty) and read
   the new file's diff before committing it.
4. **Commit the new `legal-archive/<version>/` folder** in the same commit
   as the page change.

The build prints a warning if any compliance page's `<main>` content
changed without a version bump &mdash; do not ignore that warning, it
means the archive is stale.

Full convention: `legal-archive/README.md`.

## Compliance page style guard

`scripts/check-legal-pages.js` runs in `build.js` and **fails the build** if
any compliance page contains em dashes (`&mdash;`, literal em dash), text
double-hyphens (` -- `), or broken in-page anchors. Keep the copy plain
(use commas, parentheses, or separate sentences instead of em dashes). The
footer business-hours en dash (`Mon-Fri: 9:00 AM - 5:00 PM`, using a real
en dash) sits outside `<main>` and is intentionally allowed.

## Merging PRs

No branch protection, and main deploys to production. **Never `gh pr merge` directly:** merge from the host with `~/scripts/site-safe-merge.sh <PR#> <approved-head-sha>`, after a final review of that exact head. It requires all 7 named checks present and passing on that head (analytics-validation, blog-validation, content-guard, data-integrity, safe-build, test, Cloudflare Pages) and squash-merges only if the head has not moved.

Never use this repo's old `scripts/gh-safe-merge.sh` (removed in X-023): it was site-supplied code that ran on the host with `gh` credentials.
