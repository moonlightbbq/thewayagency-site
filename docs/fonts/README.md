# Montserrat (self-hosted)

The site's one typeface, served from `src/css/fonts/` instead of Google Fonts (SEO-11).
This note lives in docs/ because the build copies `src/css/` whole and would publish it.

| File | Subset | Weights |
|---|---|---|
| `montserrat-v31-latin.woff2` | latin (preloaded on every page) | 300-700, variable |
| `montserrat-v31-latin-ext.woff2` | latin-ext (loads only for those characters) | 300-700, variable |

- Source: Google Fonts css2 API, `family=Montserrat:wght@300..700`, Montserrat v31,
  fetched 2026-12-09. The `unicode-range` of each subset is Google's own.
- Licence: SIL Open Font License 1.1, `src/css/fonts/OFL.txt`, kept beside the fonts (Copyright 2024 The Montserrat.Git
  Project Authors). The OFL allows bundling and serving the font with the site.
- The `@font-face` rules and the preload are written into every page's `<head>` by
  `scripts/lib/head-assets.js`.
- `/src/css/*` is cached as immutable (`_headers`): never replace a file in place.
  A new font version gets a new file name, then update `FONT_FILES` in head-assets.js.
