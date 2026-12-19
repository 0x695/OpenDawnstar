// Walks the game's files and writes sw-manifest.json: the precache list for sw.js
// and a version hash taken from the file contents. Run it after any change to
// the game files, before deploying:
//
//   node tools/make-precache.mjs
//
// The service worker caches everything listed here under a cache name that
// includes the hash, so a changed file gets a new cache on the next visit.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'sw-manifest.json';

// Files the game needs to run offline. Test code, docs, tools and the repo
// metadata are left out.
const TOP_FILES = ['index.html', 'game.html', 'manifest.webmanifest', 'sw.js'];
const TREES = ['src', 'assets'];
const SKIP_NAMES = new Set(['.DS_Store', 'Thumbs.db']);

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || SKIP_NAMES.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = new Set();
for (const f of TOP_FILES) files.add(f);
for (const tree of TREES) {
  for (const full of walk(join(root, tree), [])) {
    files.add(relative(root, full).split(sep).join('/'));
  }
}
const list = [...files].filter((f) => f !== OUT).sort();

const hash = createHash('sha256');
for (const f of list) {
  hash.update(f + '\0');
  hash.update(readFileSync(join(root, f)));
  hash.update('\0');
}
const version = hash.digest('hex').slice(0, 12);

const manifest = { version, files: list };
writeFileSync(join(root, OUT), JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${OUT}: ${list.length} files, version ${version}`);
