import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

// Follow code manifests only. Dataset manifests refer to files reconstructed outside the repository.
export function protocolDigest(path = resolve(import.meta.dirname, 'protocol.sha256')) {
  const checked = new Set<string>();
  function verify(file: string): string {
    const bytes = readFileSync(file);
    if (!checked.has(file) && /\/(?:frozen|protocol)\.sha256$/.test(file)) {
      checked.add(file);
      for (const entry of bytes.toString().trimEnd().split('\n')) {
        const match = /^([\da-f]{64})  (.+)$/.exec(entry);
        assert(match, 'Bad checksum entry in ' + file);
        assert.equal(verify(resolve(dirname(file), match[2])), match[1], 'Changed protocol file ' + match[2]);
      }
    }
    return sha(bytes);
  }
  return verify(resolve(path));
}
