/**
 * build/404-suggestions.json carries page titles as text (sage-server BL-07
 * fix round 4, a review nit). generate-blog.js HTML-escapes the <title> it
 * prints, and scripts/generate-404-data.js scrapes titles from the built
 * pages, so without decoding the JSON carried "Agency&#39;s" where main had
 * "Agency's". Runs the real script against a temp tree with synthetic pages.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');

test('titles scraped from built blog pages are decoded back to text', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-404-'));
  try {
    for (const dir of ['scripts/lib', 'data', 'build/blog']) fs.mkdirSync(path.join(tmp, dir), { recursive: true });
    fs.copyFileSync(path.join(REPO, 'scripts', 'generate-404-data.js'), path.join(tmp, 'scripts', 'generate-404-data.js'));
    fs.copyFileSync(path.join(REPO, 'scripts', 'lib', 'site-urls.js'), path.join(tmp, 'scripts', 'lib', 'site-urls.js'));
    fs.writeFileSync(path.join(tmp, 'data', 'products.json'), JSON.stringify({ personal: [] }));
    fs.writeFileSync(path.join(tmp, 'data', 'landing-pages.json'), JSON.stringify({ cities: [], industries: [] }));
    const page = (title) => `<!DOCTYPE html><html><head><title>${title} | The Way Agency</title></head><body></body></html>`;
    fs.writeFileSync(path.join(tmp, 'build', 'blog', 'test-apostrophe.html'), page('Giving Back: The Way Agency&#39;s Year'));
    fs.writeFileSync(path.join(tmp, 'build', 'blog', 'test-entities.html'), page('Home &amp; Auto: &quot;Bundling&quot; &lt;101&gt; &amp;lt;'));
    const run = spawnSync(process.execPath, [path.join(tmp, 'scripts', 'generate-404-data.js')], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const out = JSON.parse(fs.readFileSync(path.join(tmp, 'build', '404-suggestions.json'), 'utf8'));
    const title = (slug) => out.find((s) => s.url === `/blog/${slug}`).title;
    // Printed in sentence case (integration round), with The Way Agency kept.
    assert.equal(title('test-apostrophe'), "Giving back: The Way Agency's year");
    assert.equal(title('test-entities'), 'Home & auto: "Bundling" <101> &lt;', '&amp; is decoded last, once');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// UX-13 review r1: county names as whole phrases unless unambiguous, county
// hubs, everyday product words, and the hand-made About/legal pages.
test('county keywords, county hubs, product aliases and site pages', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-404-'));
  try {
    for (const dir of ['scripts/lib', 'data', 'build']) fs.mkdirSync(path.join(tmp, dir), { recursive: true });
    fs.copyFileSync(path.join(REPO, 'scripts', 'generate-404-data.js'), path.join(tmp, 'scripts', 'generate-404-data.js'));
    fs.copyFileSync(path.join(REPO, 'scripts', 'lib', 'site-urls.js'), path.join(tmp, 'scripts', 'lib', 'site-urls.js'));
    fs.writeFileSync(path.join(tmp, 'data', 'products.json'), JSON.stringify({
      personal: [{ id: 'home', name: 'Home Insurance', slug: 'home', url: '/personal/home' }],
    }));
    fs.writeFileSync(path.join(tmp, 'data', 'landing-pages.json'), JSON.stringify({
      cities: [
        { city: 'Owensboro', slug: 'owensboro-ky', county: 'Daviess County', state: 'KY' },
        { city: 'Mt. Washington', slug: 'mt-washington-ky', county: 'Bullitt County', state: 'KY' },
        { city: 'Frankfort', slug: 'frankfort-ky', county: 'Franklin County', state: 'KY' },
        { city: 'Franklin', slug: 'franklin-tn', county: 'Williamson County', state: 'TN' },
        { city: 'Johnson City', slug: 'johnson-city-tn', county: 'Washington County', state: 'TN' },
      ],
      counties: [{ slug: 'daviess-county-ky', county_name: 'Daviess County', state: 'KY', parent_city_slug: 'owensboro-ky' }],
      industries: [],
    }));
    const run = spawnSync(process.execPath, [path.join(tmp, 'scripts', 'generate-404-data.js')], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const out = JSON.parse(fs.readFileSync(path.join(tmp, 'build', '404-suggestions.json'), 'utf8'));
    const entry = (url) => out.find((s) => s.url === url);
    const keys = (url) => entry(url).keywords;
    assert.ok(keys('/insurance/mt-washington-ky').includes('bullitt'), 'an unambiguous county name stands alone');
    assert.ok(keys('/insurance/mt-washington-ky').includes('bullitt county'));
    assert.ok(keys('/insurance/johnson-city-tn').includes('washington county'));
    assert.ok(!keys('/insurance/johnson-city-tn').includes('washington'), '"washington" is also a city word: phrase only');
    assert.ok(!keys('/insurance/frankfort-ky').includes('franklin'), '"franklin" is also a city: phrase only');
    const hub = entry('/insurance/daviess-county-ky');
    assert.equal(hub.title, 'Insurance in Daviess County, KY');
    assert.ok(hub.keywords.includes('daviess') && hub.keywords.includes('owensboro'));
    assert.ok(entry('/personal/home').aliases.includes('homeowners'));
    for (const u of ['/about/claims', '/about/team', '/about/careers/apply', '/privacy']) assert.ok(entry(u), u);
    assert.ok(!entry('/about/').keywords.includes('team'), '"team" belongs to /about/team');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
