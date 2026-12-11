import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HAPTICS, haptic, rubberBand } from './motion.ts';

test('esneme: sınır içinde aynen, dışında %30, alt sınırda en az 40 px', () => {
  assert.equal(rubberBand(300, 90, 700), 300);
  assert.equal(rubberBand(800, 90, 700), 730);
  assert.equal(rubberBand(60, 90, 700), 81);
  assert.equal(rubberBand(-500, 90, 700), 40);
});

test('titreşim: desteklenen cihazda kalıp gönderilir, desteklenmeyende sessizce atlanır', () => {
  const calls: unknown[] = [];
  const g = globalThis as { navigator?: unknown };
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: (p: unknown) => calls.push(p) }, configurable: true });
  try {
    haptic('success');
    haptic();
    assert.deepEqual(calls, [[...HAPTICS.success], HAPTICS.tap]);
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
    assert.doesNotThrow(() => haptic('heavy'));
  } finally {
    if (saved) Object.defineProperty(globalThis, 'navigator', saved);
    else delete g.navigator;
  }
});
