import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainOf, sameKind } from '../cafeChains.js';

test('zincir alt adları ve marka etiketinin farklı yazımları aynı zincire eşlenir', () => {
  assert.equal(chainOf({ name: 'Starbucks Reserve' }), 'Starbucks');
  assert.equal(chainOf({ brand: 'Caffe Nero', name: 'X' }), 'Caffè Nero');
  assert.equal(chainOf({ name: 'Gloria Jeans Coffees' }), "Gloria Jean's");
  assert.equal(chainOf({ name: 'Kahve Dünyası Express' }), 'Kahve Dünyası');
  assert.equal(chainOf({ name: 'KAHVE DÜNYASI' }), 'Kahve Dünyası');
});

test('benzer adlı zincirler karışmaz', () => {
  assert.equal(chainOf({ name: 'Kahve Diyarı' }), 'Kahve Diyarı');
  assert.equal(chainOf({ name: 'Espresso Lab' }), 'Espressolab');
});

test('zincir olmayan kafeler eşleşmez', () => {
  assert.equal(chainOf({ name: 'Mahalle Kahvesi' }), null);
  assert.equal(chainOf({ name: 'Madonna Cafe' }), null);
  assert.equal(chainOf({ name: 'Costa Kafe' }), null);
  assert.equal(chainOf({}), null);
});

test('aynı yer sayılma: cami/AVM yalnızca türe, kafe ayrıca zincire bakar', () => {
  assert.equal(sameKind({ category: 'cami', name: 'A' }, { category: 'cami', name: 'B' }), true);
  assert.equal(sameKind({ category: 'cami', name: 'A' }, { category: 'avm', name: 'A' }), false);
  // AVM'de yan yana iki farklı zincir: iki ayrı şube
  assert.equal(sameKind({ category: 'kafe', name: 'Starbucks' }, { category: 'kafe', name: 'Caffè Nero' }), false);
  assert.equal(sameKind({ category: 'kafe', name: 'Starbucks' }, { category: 'kafe', name: 'Starbucks Karşıyaka – Tuna' }), true);
  // Zincir olmayan kafe ile zincir şubesi ayrı mekanlardır
  assert.equal(sameKind({ category: 'kafe', name: 'Coffy' }, { category: 'kafe', name: 'Mahalle Kahvesi' }), false);
});

test('zincir yalnızca marka kimliğinden biliniyorsa (ad "Costa") kayıttaki chain alanı kullanılır', () => {
  assert.equal(sameKind({ category: 'kafe', name: 'Costa', chain: 'Costa Coffee' }, { category: 'kafe', name: 'Costa', chain: 'Costa Coffee' }), true);
  assert.equal(chainOf({ name: 'Costa', 'brand:wikidata': 'Q608845' }), 'Costa Coffee');
});
