const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Pool } = require('./../apps/api/node_modules/pg');

const rootDir = resolve(__dirname, '..');
const envPath = resolve(rootDir, '.env');
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

if (!process.argv.includes('--confirm')) {
  process.stderr.write(
    'GUVENLIK KILIDI: database/migrations/001_studid_verification.sql dosyasini uygulamak icin:\n  pnpm db:migrate:studid -- --confirm\n',
  );
  process.exit(1);
}

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl || rawUrl.includes('REPLACE_ME')) {
  process.stderr.write(
    'HATA: Kok dizindeki .env dosyasinda gercerli bir DATABASE_URL tanimli degil.\n',
  );
  process.exit(1);
}

const parsedUrl = new URL(rawUrl);
if (['disable', 'allow', 'prefer'].includes(parsedUrl.searchParams.get('sslmode'))) {
  process.stderr.write('HATA: Guvensiz sslmode reddedildi. sslmode=require kullanin.\n');
  process.exit(1);
}
parsedUrl.searchParams.delete('sslmode');

const certPath = process.env.DATABASE_CA_CERT_PATH
  ? resolve(rootDir, process.env.DATABASE_CA_CERT_PATH)
  : null;
const ssl =
  certPath && existsSync(certPath)
    ? { rejectUnauthorized: true, ca: readFileSync(certPath, 'utf8') }
    : { rejectUnauthorized: true };

async function main() {
  const sql = readFileSync(
    resolve(rootDir, 'database/migrations/001_studid_verification.sql'),
    'utf8',
  );
  const pool = new Pool({
    connectionString: parsedUrl.toString(),
    ssl,
    connectionTimeoutMillis: 10000,
  });

  try {
    await pool.query(sql);
    process.stdout.write(
      'BASARILI! 001_studid_verification.sql (core.university_entities, core.studid_verifications) uygulandi.\n',
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  process.stderr.write(`Studid migration hatasi: ${err.message}\n`);
  process.exit(1);
});
