import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { US_IPA_PATH } from '../src/features/dictionary/local-ipa.ts';

// ZIP compression belongs to the outer package. Check bytes too, so a renamed
// archive or a compressed response saved with a .txt suffix cannot slip through.
const archiveSuffix =
  /\.(?:zip|zipx|jar|xpi|crx|apk|gz|gzip|tgz|tar|bz2?|tbz2?|xz|txz|7z|rar|zst|br|lz4|lzma|cab|svgz)$/i;
const archiveHeaders = [
  '504b0304',
  '504b0506',
  '504b0708', // ZIP
  '1f8b', // gzip
  '377abcaf271c',
  '526172211a07', // 7-Zip, RAR
  '425a68',
  'fd377a585a00',
  '28b52ffd',
  '04224d18', // bzip2, XZ, Zstandard, LZ4
].map((hex) => Buffer.from(hex, 'hex'));

export function validateExtensionAssets(files: ReadonlyMap<string, Buffer>) {
  if (!files.has('manifest.json')) throw new Error('Extension package needs manifest.json at the archive root');
  const names = new Set<string>();
  for (const [name, bytes] of files) {
    const key = name.toLowerCase();
    if (
      /[\\:\x00-\x1f]/.test(name) ||
      name.split('/').some((part) => !part || part === '.' || part === '..') ||
      names.has(key) ||
      key.endsWith('/manifest.json')
    )
      throw new Error(`Unsafe or duplicate extension path: ${name}`);
    names.add(key);
    if (
      archiveSuffix.test(name) ||
      archiveHeaders.some((header) => bytes.subarray(0, header.length).equals(header)) ||
      bytes.toString('ascii', 257, 262) === 'ustar'
    )
      throw new Error(`Nested archive or compressed extension asset: ${name}`);
  }

  const notice = posix.join(posix.dirname(US_IPA_PATH), 'NOTICE.txt');
  const checksum = files
    .get(notice)
    ?.toString()
    .match(/SHA-256:\s*([a-f0-9]{64})\b/)?.[1];
  const text = files.get(US_IPA_PATH);
  if (!checksum) throw new Error(`Missing dictionary notice or checksum: ${notice}`);
  if (!text || createHash('sha256').update(text).digest('hex') !== checksum)
    throw new Error(`Missing or modified dictionary: ${US_IPA_PATH}`);
  const worker = files.get('background.js');
  if (!worker?.includes(US_IPA_PATH) || worker.includes(US_IPA_PATH + '.gz'))
    throw new Error(`Background worker must load ${US_IPA_PATH}`);
}
