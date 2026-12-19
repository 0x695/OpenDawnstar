// `node --check` misses duplicate declarations and bad imports, so really load
// every module.
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { installDom, installLocalStorage } from './helpers.js';

installLocalStorage();
installDom();

for (const file of readdirSync(new URL('../src/', import.meta.url), { recursive: true })) {
  if (!file.endsWith('.js')) continue;
  test(`loads src/${file.replaceAll('\\', '/')}`, async () => {
    await import(`../src/${file.replaceAll('\\', '/')}`);
  });
}
