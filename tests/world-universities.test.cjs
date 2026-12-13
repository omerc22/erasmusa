const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { test } = require('node:test');

const {
  UniversitySearchResponseSchema,
} = require('../packages/shared/dist/index.js');
const {
  LaPdfParserService,
} = require('../apps/api/dist/onboarding/la-pdf-parser.js');
const {
  UniversitiesController,
} = require('../apps/api/dist/universities/universities.controller.js');
const {
  foldUniversityAscii,
  WorldUniversitiesService,
} = require('../apps/api/dist/universities/world-universities.service.js');

const DATASET_PATH = resolve(
  __dirname,
  '../apps/api/data/world_universities_and_domains.json',
);

test('WorldUniversitiesService loads Hipo dataset into memory once and supports ASCII folding and country filtering', () => {
  const service = new WorldUniversitiesService(DATASET_PATH);
  assert.ok(
    service.getCount() > 5000,
    `Expected > 5000 loaded universities, got ${service.getCount()}`,
  );

  assert.equal(foldUniversityAscii('İstanbul'), 'istanbul');
  assert.equal(foldUniversityAscii('Poznań'), 'poznan');
  assert.equal(foldUniversityAscii('München'), 'munchen');

  // "istanbul" matches Istanbul universities regardless of Turkish İ/ı
  const istanbulMatches = service.search({ q: 'istanbul', limit: 15 });
  assert.ok(istanbulMatches.length > 0);

  // "poznan" matches Poznań universities
  const poznanMatches = service.search({
    query: 'poznan',
    country: 'Poland',
    limit: 10,
  });
  assert.ok(poznanMatches.length > 0);
  assert.equal(
    poznanMatches.every((u) => u.country === 'Poland'),
    true,
  );

  // Non-curated Hipo entry (e.g. Vancouver Film School) is searchable with country filter
  const controller = new UniversitiesController(service);
  const apiRes = controller.search({
    q: 'Vancouver Film School',
    country: 'CA',
    limit: 5,
  });
  const validated = UniversitySearchResponseSchema.parse(apiRes);
  assert.equal(validated.items[0].name, 'Vancouver Film School');
  assert.equal(validated.items[0].country, 'Canada');
  assert.equal(validated.items[0].domain, 'vfs.edu');
});

test('LaPdfParserService matches Hipo dataset universities with ASCII folding and wipes PDF buffer', async () => {
  const service = new WorldUniversitiesService(DATASET_PATH);
  const parser = new LaPdfParserService(
    {
      async extractText(buf) {
        return buf.toString('utf8');
      },
    },
    service,
  );

  const pdfBuffer = Buffer.from(
    '%PDF-1.7\nErasmus+ Learning Agreement\nReceiving Institution: Adam Mickiewicz University in Poznan\n',
    'utf8',
  );

  const result = await parser.parseAndDestroy(pdfBuffer, 'application/pdf');
  assert.equal(result.parsedSuccessfully, true);
  assert.equal(result.pdfDestroyed, true);
  assert.ok(result.candidates.length >= 1);
  assert.ok(
    result.candidates[0].name.toLowerCase().includes('adam mickiewicz'),
  );
  assert.equal(pdfBuffer.every((b) => b === 0), true);

  // Also test a non-curated Hipo university from the JSON file
  const hipoPdf = Buffer.from(
    '%PDF-1.7\nHost Institution: Xavier Institute of Engineering\n',
    'utf8',
  );
  const hipoResult = await parser.parseAndDestroy(hipoPdf, 'application/pdf');
  assert.equal(hipoResult.parsedSuccessfully, true);
  assert.equal(hipoResult.candidates[0].name, 'Xavier Institute of Engineering');
  assert.equal(hipoResult.candidates[0].confidence, 'high');
});
