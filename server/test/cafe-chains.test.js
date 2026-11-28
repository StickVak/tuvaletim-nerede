import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainOf, izmirChainOf, IZMIR_CHAINS, sameKind } from '../cafeChains.js';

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

test('İzmir zincirleri: yalnızca onaylı 7 zincir, doğru türle', () => {
  assert.deepEqual(IZMIR_CHAINS.map((c) => c.name).sort(), ['Burger King', 'KFC', 'Kahve Dünyası', "Köfteci Yusuf", "McDonald's", 'Popeyes', 'Starbucks']);
  assert.deepEqual(izmirChainOf({ name: "McDonald's" }), { name: "McDonald's", category: 'restoran' });
  assert.deepEqual(izmirChainOf({ name: 'Mc Donalds Alsancak' }), { name: "McDonald's", category: 'restoran' });
  assert.deepEqual(izmirChainOf({ brand: 'Burger King', name: 'BK Bornova' }), { name: 'Burger King', category: 'restoran' });
  assert.deepEqual(izmirChainOf({ name: 'Starbucks Reserve' }), { name: 'Starbucks', category: 'kafe' });
  assert.deepEqual(izmirChainOf({ name: 'Köfteci Yusuf' }), { name: 'Köfteci Yusuf', category: 'restoran' });
  for (const name of ['Subway', 'Mado', 'Komagene', "Domino's Pizza", 'Caffè Nero', 'Kahve Diyarı', 'Özsüt', 'Sbarro', 'Espressolab', "Gloria Jean's"]) {
    assert.equal(izmirChainOf({ name }), null, name);
  }
});
