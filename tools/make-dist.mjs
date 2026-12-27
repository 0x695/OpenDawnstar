// Copies the files the Windows and Android builds ship into src-tauri/dist, or
// into the folder given as the first argument. The landing
// page, the service worker and the web-only images are left out.
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ? resolve(process.argv[2]) : join(root, 'src-tauri', 'dist');
const WEB_ONLY = ['assets/img/screens', 'assets/img/og.png'];

// (fs.cpSync hangs on this tree with Node 24 on Windows, so files are copied one by one.)
function copy(path) {
  const from = join(root, path);
  if (WEB_ONLY.includes(path)) return;
  if (!statSync(from).isDirectory()) {
    copyFileSync(from, join(out, path));
    return;
  }
  mkdirSync(join(out, path), { recursive: true });
  for (const name of readdirSync(from)) copy(`${path}/${name}`);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const path of ['game.html', 'src', 'assets']) copy(path);
console.log(`wrote ${relative(root, out)}`);
