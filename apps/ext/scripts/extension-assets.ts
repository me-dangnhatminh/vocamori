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
const dictionaryPath = /(?:^|\/)(?:dictionary|ipa|morphology-data)(?:\/|$)|(?:^|\/)en_US\.txt$/i;
const dictionaryMarkers = [
  'en_US.txt',
  'azidothymidine', // IPA lexicon, including a renamed file or inlined source
  'General American IPA fallback.',
  'Signals a contrast or nuanced concession between two clauses.',
  'Introduces the existence or presence of a state, idea, or distinction.',
  'Connects a past action or experience to the present moment.',
].map((marker) => Buffer.from(marker));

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
      /\.(?:db|sqlite3?)(?:-(?:wal|shm|journal))?$/i.test(name) ||
      bytes.toString('latin1', 0, 16) === 'SQLite format 3\0'
    ) {
      throw new Error('Refusing to package a server database');
    }
    if (
      archiveSuffix.test(name) ||
      archiveHeaders.some((header) => bytes.subarray(0, header.length).equals(header)) ||
      bytes.toString('ascii', 257, 262) === 'ustar'
    )
      throw new Error(`Nested archive or compressed extension asset: ${name}`);
    if (dictionaryPath.test(name) || dictionaryMarkers.some((marker) => bytes.includes(marker))) {
      throw new Error(`Refusing to package server dictionary data: ${name}`);
    }
  }
}
