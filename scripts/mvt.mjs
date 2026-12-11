/**
 * Mapbox Vector Tile (MVT) çözümleyici — yalnızca nokta özellikleri; tam sayı değerleri KAYIPSIZ.
 *
 * Mapillary görsel kimlikleri 17 haneye ulaşır (> 2^53): genel kütüphaneler (pbf + @mapbox/vector-tile) bunları
 * JavaScript sayısına çevirirken yuvarlar ve yanlış kimlik "görsel yok" hatası verir. Burada 64 bit tam sayılar
 * BigInt olarak okunur; güvenli aralıktakiler sayıya, büyükler metne çevrilir.
 *
 * decodePoints(buf, layerName, x, y, z) → [{ lng, lat, props }]  (bozuk karo: hata fırlatır)
 */
class Reader {
  constructor(buf, pos = 0, end = buf.length) {
    this.buf = buf;
    this.pos = pos;
    this.end = end;
  }
  varintBig() {
    let result = 0n;
    let shift = 0n;
    for (;;) {
      if (this.pos >= this.end) throw new Error('MVT: beklenmeyen son');
      const b = this.buf[this.pos++];
      result |= BigInt(b & 0x7f) << shift;
      if (b < 0x80) return result;
      shift += 7n;
      if (shift > 70n) throw new Error('MVT: geçersiz varint');
    }
  }
  varint() {
    return Number(this.varintBig());
  }
  bytes() {
    const len = this.varint();
    const start = this.pos;
    this.pos += len;
    if (this.pos > this.end) throw new Error('MVT: uzunluk taşması');
    return new Reader(this.buf, start, this.pos);
  }
  string() {
    const r = this.bytes();
    return new TextDecoder().decode(this.buf.subarray(r.pos, r.end));
  }
  skip(wire) {
    if (wire === 0) this.varintBig();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) this.bytes();
    else if (wire === 5) this.pos += 4;
    else throw new Error(`MVT: desteklenmeyen tel türü ${wire}`);
    if (this.pos > this.end) throw new Error('MVT: taşma');
  }
  *fields() {
    while (this.pos < this.end) {
      const key = this.varint();
      yield [key >> 3, key & 7];
    }
  }
}

const big = (v) => (v <= BigInt(Number.MAX_SAFE_INTEGER) && v >= -BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString());
const zigzag = (v) => (v >> 1n) ^ -(v & 1n);

function readValue(r) {
  let v = null;
  for (const [f, w] of r.fields()) {
    const dv = new DataView(r.buf.buffer, r.buf.byteOffset);
    if (f === 1) v = r.string();
    else if (f === 2) { v = dv.getFloat32(r.pos, true); r.pos += 4; }
    else if (f === 3) { v = dv.getFloat64(r.pos, true); r.pos += 8; }
    else if (f === 4) v = big(BigInt.asIntN(64, r.varintBig()));
    else if (f === 5) v = big(r.varintBig());
    else if (f === 6) v = big(zigzag(r.varintBig()));
    else if (f === 7) v = r.varintBig() !== 0n;
    else r.skip(w);
  }
  return v;
}

function packed(r) {
  const p = r.bytes();
  const out = [];
  while (p.pos < p.end) out.push(p.varintBig());
  return out;
}

export function decodePoints(buf, layerName, x, y, z) {
  const tile = new Reader(buf instanceof Uint8Array ? buf : new Uint8Array(buf));
  const out = [];
  for (const [f, w] of tile.fields()) {
    if (f !== 3) { tile.skip(w); continue; }
    const layer = tile.bytes();
    let name = null;
    let extent = 4096;
    const keys = [];
    const values = [];
    const features = [];
    for (const [lf, lw] of layer.fields()) {
      if (lf === 1) name = layer.string();
      else if (lf === 2) features.push(layer.bytes());
      else if (lf === 3) keys.push(layer.string());
      else if (lf === 4) values.push(readValue(layer.bytes()));
      else if (lf === 5) extent = layer.varint();
      else layer.skip(lw);
    }
    if (name !== layerName) continue;
    const n = 2 ** z;
    for (const fr of features) {
      let tags = [];
      let type = 0;
      let geom = [];
      for (const [ff, fw] of fr.fields()) {
        if (ff === 2) tags = packed(fr).map(Number);
        else if (ff === 3) type = fr.varint();
        else if (ff === 4) geom = packed(fr);
        else fr.skip(fw);
      }
      if (type !== 1 || geom.length < 3 || Number(geom[0] & 7n) !== 1) continue; // nokta, MoveTo
      const px = Number(zigzag(geom[1]));
      const py = Number(zigzag(geom[2]));
      const lng = ((x + px / extent) / n) * 360 - 180;
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / extent)) / n))) * 180) / Math.PI;
      const props = {};
      for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = values[tags[i + 1]];
      out.push({ lng, lat, props });
    }
  }
  return out;
}
