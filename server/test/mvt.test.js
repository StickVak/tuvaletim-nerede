import test from 'node:test';
import assert from 'node:assert/strict';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { decodePoints } from '../../scripts/mvt.mjs';

// Küçük bir MVT kodlayıcı (yalnızca test): varint, alan anahtarı, uzunluklu alt ileti
const varint = (v) => {
  let n = BigInt(v);
  const out = [];
  do {
    let b = Number(n & 0x7fn);
    n >>= 7n;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
const key = (f, w) => varint((f << 3) | w);
const ld = (f, bytes) => [...key(f, 2), ...varint(bytes.length), ...bytes];
const str = (f, s) => ld(f, [...new TextEncoder().encode(s)]);
const zz = (n) => (n << 1) ^ (n >> 31);
const dbl = (f, d) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, d, true);
  return [...key(f, 1), ...b];
};
const point = (keyVals, px, py) => [
  ...key(3, 0), ...varint(1),
  ...ld(2, keyVals.flatMap((v) => varint(v))),
  ...ld(4, [...varint((1 & 7) | (1 << 3)), ...varint(zz(px)), ...varint(zz(py))]),
];
function tile(ids) {
  const values = [];
  const features = [];
  ids.forEach((id, i) => {
    values.push(ld(4, [...key(5, 0), ...varint(id)])); // uint64
    values.push(ld(4, dbl(3, 45 + i)));
    values.push(ld(4, [...key(7, 0), ...varint(i % 2)]));
    features.push(ld(2, point([0, i * 3, 1, i * 3 + 1, 2, i * 3 + 2], 1000 + i * 10, 2000)));
  });
  const layer = [...key(15, 0), ...varint(2), ...str(1, 'image'), ...features.flat(), ...str(3, 'id'), ...str(3, 'compass_angle'), ...str(3, 'is_pano'),
    ...values.flat(), ...key(5, 0), ...varint(4096)];
  return new Uint8Array([...ld(3, [...key(15, 0), ...varint(2), ...str(1, 'diger')]), ...ld(3, layer)]);
}

test('MVT: küçük kimliklerde kütüphaneyle aynı sonuç (konum, yön, 360°)', () => {
  const buf = tile([123456789n, 987654321n]);
  const mine = decodePoints(buf, 'image', 9687, 6207, 14);
  const layer = new VectorTile(new Pbf(buf)).layers.image;
  assert.equal(mine.length, 2);
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    const [lng, lat] = f.toGeoJSON(9687, 6207, 14).geometry.coordinates;
    assert.ok(Math.abs(mine[i].lng - lng) < 1e-9 && Math.abs(mine[i].lat - lat) < 1e-9);
    assert.equal(mine[i].props.id, f.properties.id);
    assert.equal(mine[i].props.compass_angle, f.properties.compass_angle);
    assert.equal(mine[i].props.is_pano, f.properties.is_pano);
  }
});

test('MVT: 17 haneli kimlik kayıpsız (kütüphane yuvarlar)', () => {
  const id = 26808080115457091n;
  const buf = tile([id]);
  assert.equal(decodePoints(buf, 'image', 0, 0, 14)[0].props.id, '26808080115457091');
  assert.notEqual(String(new VectorTile(new Pbf(buf)).layers.image.feature(0).properties.id), '26808080115457091', 'kütüphane yuvarlıyor');
});

test('MVT: bozuk karo hata fırlatır (çağıran atlar), başka katman yok sayılır', () => {
  assert.throws(() => decodePoints(new Uint8Array([0x1a, 0xff, 0xff, 0x7f, 1]), 'image', 0, 0, 14));
  assert.deepEqual(decodePoints(tile([1n]), 'yok', 0, 0, 14), []);
});
