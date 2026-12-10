/**
 * Asset & File Copying
 * Handles copying CSS, JS, assets, root files, hand-crafted pages, and portal pages.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dest) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function writeVersionJson(BUILD, versionInfo) {
  fs.writeFileSync(path.join(BUILD, 'version.json'), JSON.stringify(versionInfo, null, 2));
  console.log('  ✓ version.json written');
}

function copyCss(SRC, BUILD, minify) {
  const srcDir = path.join(SRC, 'css');
  const destDir = path.join(BUILD, 'src', 'css');
  ensureDir(destDir);
  let totalBefore = 0, totalAfter = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.css')) {
      const raw = fs.readFileSync(path.join(srcDir, entry.name), 'utf8');
      totalBefore += raw.length;
      if (minify) {
        const min = minifyCss(raw);
        totalAfter += min.length;
        fs.writeFileSync(path.join(destDir, entry.name), min);
      } else {
        totalAfter += raw.length;
        fs.copyFileSync(path.join(srcDir, entry.name), path.join(destDir, entry.name));
      }
    } else if (entry.isDirectory()) {
      copyDir(path.join(srcDir, entry.name), path.join(destDir, entry.name));
    }
  }
  console.log(`  ✓ CSS copied${minify ? ` (minified: ${(totalBefore / 1024).toFixed(1)}KB → ${(totalAfter / 1024).toFixed(1)}KB)` : ''}`);
}

function copyJs(SRC, BUILD, minify) {
  const srcDir = path.join(SRC, 'js');
  if (!fs.existsSync(srcDir)) return;
  const destDir = path.join(BUILD, 'src', 'js');
  ensureDir(destDir);

  let terserBin = null;
  if (minify) {
    try {
      terserBin = require.resolve('terser/bin/terser');
    } catch (e) {
      console.warn('  ⚠ terser not installed — falling back to raw JS copy');
    }
  }

  let totalBefore = 0, totalAfter = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (entry.isFile() && entry.name === 'app.js') {
      // Built app.js = attribution.js (window.TWA) + app.js. Prepending at
      // build time gives every page that loads app.js the shared attribution
      // module in guaranteed order, with zero HTML edits across the ~40
      // hand-written pages. attribution.js is ALSO copied standalone (the
      // loop's normal path) for /intake/, which deliberately never loads
      // app.js. app.js references window.TWA, so order matters.
      // business-hours.js (window.TWA_HOURS, the one hours constant) is prepended the
      // same way, ahead of attribution.js.
      let combined = fs.readFileSync(srcPath, 'utf8');
      for (const name of ['attribution.js', 'business-hours.js']) {
        const p = path.join(srcDir, name);
        if (fs.existsSync(p)) combined = fs.readFileSync(p, 'utf8') + '\n;\n' + combined;
      }
      totalBefore += combined.length;
      if (terserBin) {
        const tmpPath = destPath + '.concat.tmp';
        fs.writeFileSync(tmpPath, combined);
        execFileSync(process.execPath, [terserBin, tmpPath, '--compress', 'passes=2', '--mangle', '--output', destPath], { stdio: ['ignore', 'ignore', 'inherit'] });
        fs.unlinkSync(tmpPath);
      } else {
        fs.writeFileSync(destPath, combined);
      }
      totalAfter += fs.statSync(destPath).size;
    } else if (entry.isFile() && entry.name.endsWith('.js') && terserBin) {
      totalBefore += fs.statSync(srcPath).size;
      execFileSync(process.execPath, [terserBin, srcPath, '--compress', 'passes=2', '--mangle', '--output', destPath], { stdio: ['ignore', 'ignore', 'inherit'] });
      totalAfter += fs.statSync(destPath).size;
    } else {
      fs.copyFileSync(srcPath, destPath);
      const sz = fs.statSync(srcPath).size;
      totalBefore += sz;
      totalAfter += sz;
    }
  }
  console.log(`  ✓ JS copied${terserBin ? ` (minified: ${(totalBefore / 1024).toFixed(1)}KB → ${(totalAfter / 1024).toFixed(1)}KB)` : ''}`);
}

function copyAssets(SRC, BUILD) {
  if (fs.existsSync(path.join(SRC, 'assets'))) {
    copyDir(path.join(SRC, 'assets'), path.join(BUILD, 'src', 'assets'));
    console.log('  ✓ Assets copied');
  }
}

function copyRootPages(SRC, BUILD, injectVersion) {
  const rootPages = ['index.html', 'contact.html', 'privacy.html', 'terms.html', 'login.html', '404.html', 'disclosures.html', 'privacy-notice.html', 'ai-disclosure.html', 'information-security.html', 'forrest-frank-2026.html', 'snowball-2026.html', 'boogi-bliss-advent-2026.html', 'happy-birthday.html'];
  for (const file of rootPages) {
    const src = path.join(SRC, 'pages', file);
    if (fs.existsSync(src)) {
      const content = fs.readFileSync(src, 'utf8');
      fs.writeFileSync(path.join(BUILD, file), injectVersion(content, '/' + file));
      console.log(`  ✓ ${file}`);
    }
  }
  return rootPages;
}

function copySubPages(SRC, BUILD, injectVersion) {
  const subPages = [
    ['about', 'index.html'],
    ['about', 'team.html'],
    ['about', 'locations.html'],
    ['about', 'community.html'],
    ['about', 'claims.html'],
    ['about', 'careers.html'],
    ['about/careers', 'employee-benefits-leader.html'],
    ['about/careers', 'pc-insurance-agent.html'],
    ['about/careers', 'intern.html'],
    ['about/careers', 'apply.html'],
  ];
  for (const [dir, file] of subPages) {
    const src = path.join(SRC, 'pages', dir, file);
    if (fs.existsSync(src)) {
      ensureDir(path.join(BUILD, dir));
      const content = fs.readFileSync(src, 'utf8');
      fs.writeFileSync(path.join(BUILD, dir, file), injectVersion(content, '/' + dir + '/' + file));
      console.log(`  ✓ ${dir}/${file} (hand-crafted)`);
    }
  }
  return subPages;
}

function copyRootFiles(ROOT, BUILD) {
  // The IndexNow key file (<32 hex>.txt) must be served from the host root (AEO-02).
  const indexNowKeyFiles = fs.readdirSync(ROOT).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
  // BingSiteAuth.xml: Bing Webmaster Tools re-checks this file to keep the site verified.
  for (const file of ['_redirects', '_headers', 'robots.txt', 'favicon.ico', 'site.webmanifest', 'BingSiteAuth.xml', ...indexNowKeyFiles]) {
    const src = path.join(ROOT, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(BUILD, file));
      console.log(`  ✓ ${file}`);
    }
  }
}

function copyPortalPages(SRC, BUILD, injectVersion) {
  const portalPages = [
    { src: 'intake.html', dest: 'intake/index.html', sitemap: null }, // noindexed — exclude from sitemap
    { src: 'portal.html', dest: 'portal/index.html', sitemap: null },
    { src: 'partner.html', dest: 'partner/index.html', sitemap: null },
  ];
  for (const page of portalPages) {
    const srcFile = path.join(SRC, page.src);
    if (fs.existsSync(srcFile)) {
      const destDir = path.join(BUILD, path.dirname(page.dest));
      ensureDir(destDir);
      const pageContent = fs.readFileSync(srcFile, 'utf8');
      fs.writeFileSync(path.join(BUILD, page.dest), injectVersion(pageContent, '/' + page.dest));
      console.log(`  ✓ ${page.dest}`);
    }
  }
  return portalPages;
}

// '+' and '-' are deliberately NOT in the symbol class: calc() requires whitespace
// around a binary + or -, and Chrome drops a declaration such as
// `top:calc(100%+8px)`. Every other run of whitespace (newlines included) becomes a
// single space rather than being deleted, so a calc() split across lines keeps its
// spaces too. tests/css-minify.test.js holds both rules.
function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')      // remove comments
    .replace(/\s*([{}:;,>~])\s*/g, '$1')   // collapse whitespace around symbols
    .replace(/;\}/g, '}')                   // remove trailing semicolons
    .replace(/\s+/g, ' ')                   // collapse remaining whitespace
    .trim();
}

module.exports = {
  ensureDir,
  copyDir,
  writeVersionJson,
  copyCss,
  copyJs,
  copyAssets,
  copyRootPages,
  copySubPages,
  copyRootFiles,
  copyPortalPages,
  minifyCss,
};
