import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const MASTER_TEST_MARKER = 'ERASMUSA_MASTER_TEST_LA_V1';

/**
 * Builds a deterministic, structurally valid PDF-1.4 document for testing
 * the toggleable Master Test Learning Agreement bypass.
 */
export function buildMasterTestLearningAgreementPdf(): Buffer {
  const streamLines = [
    'BT',
    '/F1 16 Tf',
    '56 750 Td',
    '(erasmusa Master Test Learning Agreement) Tj',
    '0 -28 Td',
    '/F1 11 Tf',
    `(Marker: ${MASTER_TEST_MARKER}) Tj`,
    '0 -20 Td',
    '(Purpose: Authorized QA and admin city/university selection test artifact.) Tj',
    '0 -20 Td',
    '(Accepted ONLY when MASTER_TEST_LA_ENABLED=true and SHA-256 matches backend env.) Tj',
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamLines, 'utf8')} >>\nstream\n${streamLines}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  const header = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const parts: Buffer[] = [Buffer.from(header, 'binary')];
  const offsets: number[] = [0];
  let currentOffset = parts[0]?.byteLength ?? 0;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, 'utf8');
    parts.push(buf);
    currentOffset += buf.byteLength;
  }

  const xrefOffset = currentOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i += 1) {
    const offset = offsets[i] ?? 0;
    xrefLines.push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(Buffer.from(xrefLines.join('') + trailer, 'utf8'));

  return Buffer.concat(parts);
}

function parseOutputPath(argv: readonly string[]): string {
  const outFlagIndex = argv.findIndex((arg) => arg === '--out' || arg === '-o');
  if (outFlagIndex >= 0) {
    const candidate = argv[outFlagIndex + 1];
    if (candidate && candidate.trim().length > 0) {
      return resolve(process.cwd(), candidate.trim());
    }
  }
  return resolve(process.cwd(), 'master-test-la.pdf');
}

function main(): void {
  const outputPath = parseOutputPath(process.argv.slice(2));
  const pdfBuffer = buildMasterTestLearningAgreementPdf();
  const sha256 = createHash('sha256').update(pdfBuffer).digest('hex');

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, pdfBuffer);

  process.stdout.write(
    [
      `Generated Master Test Learning Agreement PDF: ${outputPath}`,
      `Size: ${pdfBuffer.byteLength} bytes`,
      `MASTER_TEST_LA_SHA256=${sha256}`,
      '',
      'Add the following to apps/api/.env to test (keep false in production):',
      '  MASTER_TEST_LA_ENABLED=true',
      `  MASTER_TEST_LA_SHA256=${sha256}`,
      '',
    ].join('\n'),
  );
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  process.argv[1].endsWith('generate-master-test-la.ts');

if (isDirectExecution) {
  main();
}
