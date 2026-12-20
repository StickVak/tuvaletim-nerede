import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import en from './en.ts';

const SRC = new URL('..', import.meta.url).pathname;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === 'i18n' || f === 'data' ? [] : sources(p);
    return /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
}

/** t('…') çağrılarındaki sabit anahtarlar (tek tırnaklı, kaçışlar çözülür) */
function keysIn(code: string): string[] {
  return [...code.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c)));
}

test('her t() metninin İngilizcesi var', () => {
  const missing = new Set<string>();
  for (const f of sources(SRC)) for (const k of keysIn(readFileSync(f, 'utf8'))) if (!(k in en)) missing.add(`${f.replace(SRC, '')}: ${k}`);
  assert.deepEqual([...missing], []);
});

test('mekan türlerinin İngilizcesi var', () => {
  const cats = JSON.parse(readFileSync(join(SRC, 'data/categories.json'), 'utf8')) as { label: string }[];
  for (const c of cats) assert.ok(c.label in en, c.label);
});

test('değişkenler çeviride korunur', () => {
  for (const [k, v] of Object.entries(en)) {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(vars(v), vars(k), k);
  }
});
