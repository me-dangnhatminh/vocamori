import { execFileSync } from 'node:child_process';
import { crc32, deflateRawSync } from 'node:zlib';

// A single-volume ZIP archive with UTF-8 names and deflated file entries.
export function createZip(files: ReadonlyMap<string, Buffer>): Buffer {
  const entries = [...files.keys()].sort();
  if (entries.length >= 0xffff) throw new Error('Too many files for a ZIP32 extension archive.');

  const localRecords: Buffer[] = [];
  const centralRecords: Buffer[] = [];
  let offset = 0;
  let centralSize = 0;

  for (const name of entries) {
    const path = Buffer.from(name);
    const data = files.get(name)!;
    if (path.length > 0xffff || data.length >= 0xffffffff) {
      throw new Error(`Extension file exceeds ZIP32 limits: ${name}`);
    }
    const compressed = deflateRawSync(data);

    const local = Buffer.alloc(30);
    const nextOffset = offset + local.length + path.length + compressed.length;
    if (nextOffset >= 0xffffffff) throw new Error('Extension archive exceeds ZIP32 limits.');
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4); // ZIP 2.0
    local.writeUInt16LE(1 << 11, 6); // UTF-8 filename
    local.writeUInt16LE(8, 8); // Deflate
    local.writeUInt16LE(0x21, 12); // DOS date for 1980-01-01
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(path.length, 26);
    localRecords.push(local, path, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4); // ZIP 2.0
    local.copy(central, 6, 4); // Same metadata, after the creator version field.
    central.writeUInt32LE(offset, 42);
    centralRecords.push(central, path);
    centralSize += central.length + path.length;
    offset = nextOffset;
  }

  if (centralSize + offset >= 0xffffffff) throw new Error('Extension archive exceeds ZIP32 limits.');
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localRecords, ...centralRecords, end]);
}

// CI and the release check use an independent ZIP reader. Keep the web build
// portable by requiring Info-ZIP only for verification and tests.
export function verifyZip(archive: string, expected: ReadonlyMap<string, Buffer>) {
  const names = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trimEnd().split(/\r?\n/);
  if (names.length !== expected.size || new Set(names).size !== names.length || !names.includes('manifest.json'))
    throw new Error('Invalid extension ZIP listing or missing root manifest.json');
  for (const name of names) {
    const source = expected.get(name);
    if (!source) throw new Error(`Unexpected extension ZIP entry: ${name}`);
    const unpacked = execFileSync('unzip', ['-p', archive, name], { maxBuffer: source.length + 1 });
    if (!unpacked.equals(source)) throw new Error(`Extension ZIP content differs from build: ${name}`);
  }
}
