import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sha } from '../clause/integrity.ts';
import { dictionaryFiles, dictionaryPin } from '../../../../scripts/dictionary-mode.ts';
import { fingerprint } from '../../../dictionary/src/probe-storage.ts';
import { decodeBlock, verifySnapshot } from '../../../dictionary/src/snapshot.ts';
import { mapping, project } from './lookup.ts';

function* rows(db: DatabaseSync): Generator<[string, string[]]> {
  for (const row of db.prepare('SELECT first,payload FROM blocks ORDER BY first').iterate()) {
    for (const [key, senses] of decodeBlock(row.first, row.payload)) {
      yield [key, senses.map(([group]) => group)];
    }
  }
}

function build(dir: string, output: string) {
  if (dirname(resolve(output)) === resolve(dir)) throw Error('Use a separate directory for the grammar index');
  if (
    dictionaryPin?.tag !== 'dictionary-v2.0.0' ||
    dictionaryPin.datasetVersion !== '2.0.0' ||
    dictionaryPin.schemaVersion !== '4'
  )
    throw Error('Expected dictionary-v2.0.0 with schema 4');
  const { files, tag, datasetVersion, schemaVersion } = dictionaryPin;
  for (const file of dictionaryFiles) {
    const { bytes, sha256 } = fingerprint(join(dir, file));
    if (bytes !== files[file].bytes || sha256 !== files[file].sha256) throw Error('Wrong dictionary asset: ' + file);
  }
  verifySnapshot(dir, datasetVersion);
  const db = new DatabaseSync(join(dir, 'en-vi.db'), { readOnly: true });
  try {
    const { entries, counts } = project(rows(db));
    if (counts.total !== 123709) throw Error('Unexpected English headword count');
    const data = JSON.stringify([...entries]) + '\n';
    const manifest = {
      source: { tag, datasetVersion, schemaVersion, files },
      mapping,
      counts,
      notice: readFileSync(join(dir, 'NOTICE.txt'), 'utf8'),
      sha256: sha(data),
      bytes: Buffer.byteLength(data),
    };
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, data);
    writeFileSync(output + '.manifest.json', JSON.stringify(manifest, null, 2) + '\n');
    return { counts, bytes: manifest.bytes, sha256: manifest.sha256 };
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  const [dir, output] = process.argv.slice(2);
  if (!dir || !output) throw Error('Usage: node export.ts SNAPSHOT_DIR INDEX.json');
  const start = performance.now();
  const result = build(dir, output);
  console.log(
    JSON.stringify({
      ...result,
      elapsedMs: performance.now() - start,
      cpuUs: process.cpuUsage(),
      maxRSS: process.resourceUsage().maxRSS,
    }),
  );
}
