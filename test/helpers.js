// Browser stand-ins so modules from src/ can be loaded under Node.
import { readFileSync } from 'node:fs';

export function installLocalStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  return store;
}

export function installDom() {
  const element = () => new Proxy(function () {}, {
    get: (target, key) => {
      if (key === Symbol.toPrimitive) return () => '';
      if (key === 'then') return undefined;
      if (!(key in target)) target[key] = element();
      return target[key];
    },
    apply: () => element(),
    construct: () => element(),
  });
  globalThis.document = element();
  globalThis.window = element();
  globalThis.Image = element();
  globalThis.fetch = async (url) => {
    const text = readFileSync(new URL('../' + url, import.meta.url), 'utf8');
    return { ok: true, json: async () => JSON.parse(text) };
  };
}

export function readData(name) {
  return JSON.parse(readFileSync(new URL(`../assets/data/${name}`, import.meta.url), 'utf8'));
}
