import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADS_EVERY, countEvaluation } from './adCounter.ts';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test('reklam her 3 değerlendirmede bir; gösterilince sayaç sıfırlanır', () => {
  assert.equal(ADS_EVERY, 3);
  const s = memory();
  const seq = Array.from({ length: 7 }, () => countEvaluation(s));
  assert.deepEqual(seq, [false, false, true, false, false, true, false]);
});

test('depolama yok ya da hatalı: uygulama çökmez, reklam çıkmaz', () => {
  assert.equal(countEvaluation(null), false);
  const broken = { getItem: () => { throw new Error('kapalı'); }, setItem: () => { throw new Error('dolu'); } };
  assert.equal(countEvaluation(broken), false);
  // Bozuk değer: baştan sayılır
  const s = memory();
  s.setItem('tn.ads.evaluations', 'abc');
  assert.equal(countEvaluation(s), false);
});
