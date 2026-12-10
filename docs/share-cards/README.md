# Share cards and icons (SEO-05, DES-09)

`cards.html` is the source of the nine 1200x630 share cards in
`src/assets/images/share/`. Each `<div class="card" id="card-<family>">` is one card:
navy, the TWA reverse logo (`logo-horizontal-white.png`, all white, as in the site footer), the section name in
Montserrat 600, `thewayagency.com`, the mark as a large device, and a blue/cyan/green
band. No photos, no claims: the only words are the section name (home: the site's own
H1, "The Way Insurance Gets Done", broken after "Insurance" as the H1 is, at 60px in a 600px column so "The Way Insurance" fits on one line; the hubs:
"Where we serve"). Each card's alt text (`SHARE_CARDS` alt) is a plain sentence such as
"The Way Agency: personal insurance".

| Card | Pages (scripts/lib/head-assets.js `shareFamily`) |
|---|---|
| home.png | `/` and every page not listed below (carriers, legal, giveaways without their own image) |
| personal.png | `/personal/*` |
| commercial.png | `/commercial/*` |
| life.png | `/life/*` |
| health.png | `/health/*` |
| local.png | `/insurance/*` (city and county hubs) |
| industries.png | `/industries/*` |
| blog.png | `/blog/*` (a post with its own `image` front matter keeps it) |
| about.png | `/about/*` and `/contact` |

To change a card: edit `cards.html`, open it in a browser at 100% zoom, screenshot
each card element at exactly 1200x630, optimise (`optipng -o5 -strip all`), and keep
each file under 200 KB (tests/head-assets.test.js checks size and dimensions). Cards
are cached for 7 days (`_headers` `/src/assets/*`); for an urgent change use a new
file name and update `SHARE_CARDS`.

Icons (`src/assets/images/icons/`) are the logo mark alone on navy:
`icon.svg` (favicon), `icon-32.png`, `apple-touch-icon.png` (180), `icon-192.png` and
`icon-512.png` (`/site.webmanifest`; the mark sits inside the maskable safe zone), and
`/favicon.ico` (16, 32, 48). The mark's vector master is
`src/assets/images/logo-mark.svg` (traced from logo-horizontal.png: the three shapes
match the raster to within about one pixel at 1979 px wide).
