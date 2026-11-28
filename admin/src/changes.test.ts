import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedFields } from './changes.ts';

test('yalnızca değişen alanlar gönderilir (oy çoğunluğundan gelen erişim kayda yazılmaz)', () => {
  const initial = { name: 'Burger King', publicAccess: true as boolean | null, toiletType: null, lat: 38.4 };
  assert.deepEqual(changedFields(initial, { ...initial, name: 'Burger King Alsancak' }), { name: 'Burger King Alsancak' });
  assert.deepEqual(changedFields(initial, { ...initial }), {});
  // Yönetici erişimi bilinmiyor yapabilir
  assert.deepEqual(changedFields(initial, { ...initial, publicAccess: null }), { publicAccess: null });
});

test('birlikte gönderilmesi gereken alanlar (il+ilçe, enlem+boylam) tek biri değişse de beraber gider', () => {
  const initial = { name: 'A', province: 'İzmir', district: 'Konak', lat: 38.4, lng: 27.1 };
  const groups = [['province', 'district'], ['lat', 'lng']] as const;
  assert.deepEqual(changedFields(initial, { ...initial, district: 'Buca' }, groups), { province: 'İzmir', district: 'Buca' });
  assert.deepEqual(changedFields(initial, { ...initial, lng: 27.2 }, groups), { lat: 38.4, lng: 27.2 });
});
