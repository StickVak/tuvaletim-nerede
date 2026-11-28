import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainOf } from '../../scripts/cafe-chains.mjs';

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
