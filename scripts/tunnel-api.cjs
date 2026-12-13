const { spawn } = require('node:child_process');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const mobileEnvPath = resolve(__dirname, '../apps/mobile/.env');
const apiLocalUrl = process.env.TUNNEL_TARGET_URL || 'http://127.0.0.1:3000';

function updateMobileEnv(publicUrl) {
  let content = existsSync(mobileEnvPath)
    ? readFileSync(mobileEnvPath, 'utf8')
    : '';

  if (/^EXPO_PUBLIC_API_BASE_URL=/m.test(content)) {
    content = content.replace(
      /^EXPO_PUBLIC_API_BASE_URL=.*$/m,
      `EXPO_PUBLIC_API_BASE_URL=${publicUrl}`,
    );
  } else {
    content = `${content.trimEnd()}\nEXPO_PUBLIC_API_BASE_URL=${publicUrl}\n`.trimStart();
  }

  writeFileSync(mobileEnvPath, content, 'utf8');
}

process.stdout.write(
  `Starting Cloudflare Quick Tunnel for ${apiLocalUrl}...\n`,
);

const child = spawn(
  'cloudflared',
  ['tunnel', '--url', apiLocalUrl],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

let announced = false;

function inspectOutput(chunk) {
  const text = chunk.toString();
  const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(text);
  if (match && !announced) {
    announced = true;
    const publicUrl = match[0];
    updateMobileEnv(publicUrl);
    process.stdout.write('\n============================================================\n');
    process.stdout.write(`Public API Tunnel Ready: ${publicUrl}\n`);
    process.stdout.write(`Updated apps/mobile/.env -> EXPO_PUBLIC_API_BASE_URL=${publicUrl}\n`);
    process.stdout.write('Restart Expo with: pnpm dev:mobile:tunnel\n');
    process.stdout.write('============================================================\n\n');
  }
}

child.stdout.on('data', inspectOutput);
child.stderr.on('data', inspectOutput);

child.on('error', (err) => {
  process.stderr.write(`Failed to start cloudflared: ${err.message}\n`);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
