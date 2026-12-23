import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const dataPath = 'packages/dictionary/data/ipa/en_US.txt';
let data: Promise<string> | undefined;

async function readIpaData() {
  try {
    return '\n' + (await readFile(resolve('../../', dataPath), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    // Workspace tools also run from the repository root.
    return '\n' + (await readFile(resolve(dataPath), 'utf8'));
  }
}

export async function lookupAmericanIpa(word: string): Promise<string> {
  if (!/^[a-z][a-z'’-]{0,99}$/i.test(word)) return '';
  data ??= readIpaData().catch(() => {
    data = undefined;
    return '';
  });
  const text = await data;
  const key = '\n' + word.toLowerCase().replaceAll('’', "'") + '\t';
  const start = text.indexOf(key);
  if (start < 0) return '';
  const end = text.indexOf('\n', start + 1);
  const value = text.slice(start + key.length, end < 0 ? undefined : end).trim();
  return value.length <= 80 ? value : value.split(', ')[0]!;
}
