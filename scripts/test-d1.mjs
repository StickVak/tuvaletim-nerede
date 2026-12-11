// API testlerini Cloudflare D1 uyarlayıcısı (server/d1.js) üzerinden yeniden çalıştırır (her platformda: env + spawn)
import { spawnSync } from 'node:child_process';
const r = spawnSync(process.execPath, ['--test', 'server/test/*.test.js'], { stdio: 'inherit', env: { ...process.env, TEST_DB: 'd1' } });
process.exit(r.status ?? 1);
