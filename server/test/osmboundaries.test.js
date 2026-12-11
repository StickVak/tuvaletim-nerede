import test from 'node:test';
import assert from 'node:assert/strict';
import { contains, createLocator, polygonOf } from '../../scripts/osm-boundaries.mjs';

const way = (role, pts) => ({ type: 'way', role, geometry: pts.map(([lat, lon]) => ({ lat, lon })) });
// Kare il (38–39, 27–28); içinde bir delik (38.4–38.6, 27.4–27.6); dış halka iki ayrı yoldan
const IL = { id: 1, tags: { name: 'İzmir' }, members: [
  way('outer', [[38, 27], [38, 28], [39, 28]]),
  way('outer', [[39, 28], [39, 27], [38, 27]]),
  way('inner', [[38.4, 27.4], [38.4, 27.6], [38.6, 27.6], [38.6, 27.4], [38.4, 27.4]]),
] };
const ILCE = { id: 2, tags: { name: 'Konak', 'name:tr': 'Konak' }, members: [way('outer', [[38, 27], [38, 27.3], [38.3, 27.3], [38.3, 27], [38, 27]])] };
const KOMSU = { id: 3, tags: { name: 'Χίος' }, members: [way('outer', [[38, 26], [38, 26.5], [38.5, 26.5], [38.5, 26], [38, 26]])] };

test('nokta-çokgen: parçalı dış halka, iç delik, kutu dışı', () => {
  const p = polygonOf(IL);
  assert.equal(contains(p, 38.2, 27.8), true);
  assert.equal(contains(p, 38.5, 27.5), false, 'delikte');
  assert.equal(contains(p, 39.5, 27.5), false, 'kutu dışında');
  assert.equal(contains(p, 38.95, 27.05), true);
  assert.equal(polygonOf({ id: 9, tags: {}, members: [] }), null);
});

test('bulucu: il ve ilçe adı; sınır dışı nokta null', () => {
  const locate = createLocator([IL], [ILCE, KOMSU]);
  assert.deepEqual(locate(38.1, 27.1), { il: 'İzmir', ilce: 'Konak' });
  assert.deepEqual(locate(38.8, 27.8), { il: 'İzmir', ilce: null });
  assert.deepEqual(locate(38.2, 26.2), { il: null, ilce: 'Χίος' }, 'komşu ülke: il yok → içe aktarmada elenir');
});
