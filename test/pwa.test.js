// Checks the offline-install files: every precached file exists, the list is
// not stale, and the web app manifest parses and points at real icons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');

const precache = JSON.parse(read('sw-manifest.json'));
const webManifest = JSON.parse(read('manifest.webmanifest'));

test('sw-manifest.json lists files and a version', () => {
  assert.match(precache.version, /^[0-9a-f]{12}$/);
  assert.ok(Array.isArray(precache.files) && precache.files.length > 0);
  for (const f of ['index.html', 'game.html', 'sw.js', 'manifest.webmanifest']) {
    assert.ok(precache.files.includes(f), `${f} is precached`);
  }
});

test('sw.js is stamped with the version, so browsers see each new build', () => {
  assert.ok(read('sw.js').includes(`const VERSION = '${precache.version}';`));
});

test('the version matches the file contents (run npm run precache after editing)', () => {
  const tool = join(root, 'tools', 'make-precache.mjs');
  const now = execFileSync(process.execPath, [tool, '--check'], { encoding: 'utf8' }).trim();
  assert.equal(precache.version, now);
});

test('every precached file exists', () => {
  const missing = precache.files.filter((f) => !existsSync(join(root, f)));
  assert.deepEqual(missing, []);
});

test('precache covers every game file (run npm run precache after editing)', () => {
  const listed = new Set(precache.files);
  const unlisted = [];
  for (const tree of ['src', 'assets']) {
    const walk = (dir) => {
      for (const name of readdirSync(join(root, dir))) {
        if (name.startsWith('.')) continue;
        const full = join(dir, name);
        if (statSync(join(root, full)).isDirectory()) walk(full);
        else {
          const rel = relative(root, join(root, full)).split(sep).join('/');
          if (!listed.has(rel)) unlisted.push(rel);
        }
      }
    };
    walk(tree);
  }
  assert.deepEqual(unlisted, []);
});

test('manifest.webmanifest parses and is installable', () => {
  assert.equal(webManifest.name, 'OpenDawnstar');
  assert.equal(webManifest.start_url, 'game.html');
  assert.equal(webManifest.display, 'standalone');
  assert.ok(webManifest.theme_color && webManifest.background_color);
  const sizes = webManifest.icons.filter((i) => i.type === 'image/png').map((i) => i.sizes);
  assert.ok(sizes.includes('192x192'));
  assert.ok(sizes.includes('512x512'));
});

test('every manifest icon exists and is precached', () => {
  for (const icon of webManifest.icons) {
    assert.ok(existsSync(join(root, icon.src)), `${icon.src} exists`);
    assert.ok(precache.files.includes(icon.src), `${icon.src} is precached`);
  }
});

test('both pages link the manifest, favicon and social card', () => {
  for (const page of ['index.html', 'game.html']) {
    const html = read(page);
    assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/, page);
    assert.match(html, /rel="icon"[^>]*favicon\.svg/, page);
    assert.match(html, /rel="icon"[^>]*icon-192\.png/, page);
    assert.match(html, /property="og:image" content="https:\/\/0x695\.github\.io\/OpenDawnstar\/assets\/img\/og\.png"/, page);
    assert.match(html, /name="twitter:card"/, page);
    assert.match(html, /navigator\.serviceWorker\.register\('sw\.js'\)/, page);
  }
});
