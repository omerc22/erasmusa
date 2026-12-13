const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Pool } = require('./../apps/api/node_modules/pg');

const rootDir = resolve(__dirname, '..');
const envPath = resolve(rootDir, '.env');
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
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
  const pool = new Pool({
    connectionString: parsedUrl.toString(),
    ssl,
    connectionTimeoutMillis: 8000,
  });

  try {
    const res = await pool.query(
      "SELECT version() AS pg_version, current_database() AS db_name, EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'core') AS has_core_schema",
    );
    const row = res.rows[0];
    process.stdout.write(
      `BASARILI! AWS RDS baglantisi kuruldu.\n  Veritabani: ${row.db_name}\n  Surum: ${row.pg_version}\n  'core' semasi kurulu mu: ${row.has_core_schema ? 'EVET' : 'HAYIR (pnpm db:apply-schema calistirin)'}\n`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  process.stderr.write(`AWS RDS baglanti hatasi: ${err.message}\n`);
  process.exit(1);
});
