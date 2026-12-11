/** JavaScript değeri → SQLite sabiti (d1-seed.mjs ve turso-to-d1.mjs ortak) */
export const sqlValue = (v) => {
  if (v === undefined || v === null) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`Geçersiz sayı: ${v}`);
    return String(v);
  }
  return `'${String(v).replace(/'/g, "''")}'`;
};
