// The executable Zod contract remains authoritative for semantic/evidence checks.
import { z } from 'zod';
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { geoImportSchema } from '../src/lib/geo-import/contract.ts';
const file = new URL('../docs/geo-data-import.schema.json', import.meta.url);
const schema = {
  ...z.toJSONSchema(geoImportSchema, { target: 'draft-2020-12', io: 'input' }),
  $id: 'https://raw.githubusercontent.com/shishupeng66-tech/heping-hospital-console/main/docs/geo-data-import.schema.json',
  title: 'GEO external analysis import: geo-import/1',
  $comment: 'Generated from src/lib/geo-import/contract.ts. JSON Schema validates structure only. geo:import additionally verifies actual dates/timezones, safe URLs and paths, raw hashes, verbatim evidence, cross-field rules and duplicate identities. Passing this schema is not import approval.'
};
if (process.argv.length === 3 && process.argv[2] === '--write') {
  writeFileSync(file, JSON.stringify(schema, null, 2) + '\n');
  console.log(JSON.stringify({ ok: true, written: true, file: 'docs/geo-data-import.schema.json' }));
} else if (process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--check')) {
  if (!isDeepStrictEqual(JSON.parse(readFileSync(file, 'utf8')), schema)) throw new Error('Published JSON Schema differs from executable contract; export and review it.');
  console.log(JSON.stringify({ ok: true, written: false, formatVersion: 'geo-import/1' }));
} else {
  throw new Error('Usage: node --experimental-strip-types scripts/export-geo-schema.mjs [--check | --write]');
}
