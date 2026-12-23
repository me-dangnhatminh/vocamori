import { join } from 'node:path';
import { SUPPORTED_TRANSLATION_ENGINES } from '@vocamori/shared';
import type { FixtureVersion } from './probe-config';
import { readFixture } from '@vocamori/dictionary/probe-storage';

const phrase = /^\p{L}[\p{L}\p{M}'’-]*(?: +\p{L}[\p{L}\p{M}'’-]*)*$/u;
const loaded = new Map<string, ReturnType<typeof readFixture>>();

export function probeDictionary(input: Record<string, unknown>, word: string, version: FixtureVersion): Response {
  const { sourceLanguage, targetLanguage, engine, mode = 'lookup' } = input;
  const direction =
    sourceLanguage === 'en' && targetLanguage === 'vi'
      ? 'en-vi'
      : sourceLanguage === 'vi' && targetLanguage === 'en'
        ? 'vi-en'
        : null;
  if (
    !direction ||
    word.length > 100 ||
    !phrase.test(word) ||
    mode !== 'lookup' ||
    (engine !== undefined && (typeof engine !== 'string' || !SUPPORTED_TRANSLATION_ENGINES.has(engine)))
  ) {
    return Response.json({ error: 'Invalid lookup' }, { status: 400 });
  }

  const key = version + '/' + direction;
  let sense = loaded.get(key);
  if (!sense) {
    sense = readFixture(join(process.cwd(), 'data', 'dictionary'), version, direction);
    loaded.set(key, sense);
  }
  const hit = sense.lemma === word;
  return Response.json({
    word,
    sourceLanguage,
    targetLanguage,
    meanings: hit ? { [sense.group]: [sense.text] } : {},
    senses: hit ? [{ ...sense, sources: ['sqlite'] }] : [],
    datasetVersion: version,
    partial: false,
  });
}
