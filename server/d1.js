/**
 * Cloudflare D1 bağlamasını (env.DB) libSQL istemcisinin uygulamada kullanılan arayüzüne çevirir:
 * execute({ sql, args }), batch([...]), executeMultiple(sql), close(). Böylece server/db.js'teki connectDb()
 * hem Node'da (libSQL / Turso) hem Cloudflare Workers'ta (D1) aynı kodla çalışır.
 *
 * D1 de SQLite'tır: SQL ve şema aynen geçerlidir. Farklar:
 * - Yabancı anahtarlar D1'de her zaman açıktır (PRAGMA foreign_keys gerekmez).
 * - batch() tek işlemdir (hepsi ya olur ya hiç), libSQL'in 'write' batch'i gibi.
 */
import { connectDb } from './db.js';

/** D1 sonucu → libSQL ResultSet biçimi (columns + satır dizileri + etkilenen satır + son eklenen kimlik) */
function resultSet(r) {
  const results = r?.results ?? [];
  const columns = results.length ? Object.keys(results[0]) : [];
  return {
    columns,
    rows: results.map((o) => columns.map((c) => o[c])),
    rowsAffected: r?.meta?.changes ?? 0,
    lastInsertRowid: r?.meta?.last_row_id ?? undefined,
  };
}

/** Yorum satırları atılır, ";" ile ayrılan ifadeler tek tek döner (şema metinlerinde dize içinde ";" yok) */
export function splitStatements(sql) {
  return String(sql)
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function d1Client(d1) {
  const prepare = (s) => {
    const { sql, args = [] } = typeof s === 'string' ? { sql: s } : s;
    return d1.prepare(sql).bind(...args);
  };
  return {
    async execute(s) {
      return resultSet(await prepare(s).all());
    },
    async batch(statements) {
      if (!statements.length) return [];
      return (await d1.batch(statements.map(prepare))).map(resultSet);
    },
    async executeMultiple(sql) {
      const list = splitStatements(sql);
      if (list.length) await d1.batch(list.map((q) => d1.prepare(q)));
    },
    close() {},
  };
}

/**
 * D1 üzerinde uygulama veritabanı API'si. Mekan listesi önbelleğinin sürümü, places tablosundaki tetikleyicilerin
 * artırdığı meta satırından okunur (migrations/0001_init.sql): yalıtımlar arası ortak, tek satırlık okuma.
 */
export function openD1(d1) {
  return connectDb(d1Client(d1), {
    remote: true,
    url: 'd1:DB',
    placesVersion: async (get) => `g${(await get("SELECT value FROM meta WHERE key = 'places_version'"))?.value ?? 0}`,
  });
}
