import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifySnapshot } from '../src/snapshot.ts';
import { fingerprint } from '../src/probe-storage.ts';
import { corpora, dumps, ipaDigest } from './prepare-dictionary-inputs.ts';
import { skypediaSource } from './skypedia-source.ts';
import { lexicalScenarios } from './dictionary-scenarios.ts';
import { captionSample } from './dictionary-captions.ts';
import { dictionaryFiles } from '../src/snapshot-files.ts';

const top = [
  [1000, 1],
  [3000, 0.995],
  [5000, 0.99],
  [10000, 0.98],
  [20000, 0.95],
] as const;
const sets = [
  ['en_ewt-ud-test.conllu', 19201, 9705],
  ['en_gum-ud-test.conllu', 22500, 11098],
  ['vi_vtb-ud-test.conllu', 9112, 6901],
] as const;
export function qualityCheck(root: string) {
  const read = (name: string) => JSON.parse(readFileSync(join(root, name + '.json'), 'utf8'));
  const integrity = read('integrity'),
    version = integrity.datasetVersion;
  const report = (name: string) => {
    const data = read(name);
    assert(
      ['datasetVersion', 'generated', 'node', 'sqlite', 'platform', 'arch'].every(
        (k) => typeof data[k] === 'string' && data[k] === integrity[k],
      ),
      'Mixed evaluation reports',
    );
    return data;
  };
  const { coverage, captions, provider } = report('coverage');
  const { morphology, ipaKeysTop10000, scenarios } = report('morphology');
  const { benchmark } = report('benchmark');
  const license = report('license-audit');
  const api = report('api-efficiency');
  const { missing } = report('missing-words');
  const dir = join(root, 'snapshot');
  verifySnapshot(dir, version);
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest, integrity.manifest, 'Snapshot does not match reports');
  const repeat = join(root, 'repeat');
  verifySnapshot(repeat, version);
  for (const file of dictionaryFiles)
    if (file !== 'manifest.json')
      assert.deepEqual(fingerprint(join(dir, file)), fingerprint(join(repeat, file)), 'Build mismatch');
  const second = JSON.parse(readFileSync(join(repeat, 'manifest.json'), 'utf8'));
  assert.deepEqual({ ...manifest, builtAt: null }, { ...second, builtAt: null }, 'Manifest mismatch');
  const failures: string[] = [];
  function check(name: string, pass: boolean) {
    if (!pass) failures.push(name);
  }
  const ratio = (hits: number, total: number, threshold: number) =>
    Number.isSafeInteger(hits) &&
    Number.isSafeInteger(total) &&
    total > 0 &&
    hits <= total &&
    hits >= Math.ceil(total * threshold);
  function matched(group: Record<string, number> | undefined, total: number, goal: number) {
    if (
      !group ||
      group.total !== total ||
      !['exact', 'form', 'rule', 'miss'].every((k) => Number.isSafeInteger(group[k]) && group[k] >= 0)
    )
      return false;
    return group.exact + group.form + group.rule + group.miss === total && ratio(total - group.miss, total, goal);
  }
  check('provider isolation', provider === false && api.sqliteOnly === true && api.providerCalls === 0);
  check('repeatability', integrity.repeatMatches === true);
  const bytes = manifest.files.reduce((sum: number, file: { bytes: number }) => sum + file.bytes, 0);
  check('size', bytes === integrity.bytes && bytes <= 50000000);
  check(
    'empty entries',
    manifest.files.every((file: { empty: number }) => file.empty === 0),
  );
  for (const [n, goal] of top) {
    const key = 'top' + n;
    check(key, matched(coverage[key]?.counts, n, goal) && missing[key]?.length === coverage[key].counts.miss);
  }
  for (const [key, total, content] of sets) {
    check(key + ' coverage', matched(coverage[key]?.counts, total, 0.99));
    check(key + ' content words', matched(coverage[key]?.content, content, 0.98));
    const m = morphology[key];
    check(key + ' lemma', m?.gold === total && ratio(m.first, total, 0.98));
  }
  check(
    'independent captions',
    captions?.sha256 === captionSample.sha256 &&
      captions.counts.en.total === captionSample.tokens &&
      ratio(captions.counts.en.hits, captionSample.tokens, 0.98),
  );
  const actualScenarios = lexicalScenarios(dir, version);
  if (scenarios) assert.deepEqual(scenarios, actualScenarios, 'Scenario results do not match the snapshot');
  for (const [name, pass] of Object.entries(actualScenarios)) check(name, pass);
  check('IPA entries', ratio(ipaKeysTop10000, 10000, 0.98));
  for (const key of ['en-vi', 'vi-en']) {
    const t = benchmark[key];
    check(
      key + ' benchmark',
      Number.isSafeInteger(t?.sample) &&
        t.sample >= 10000 &&
        Number.isSafeInteger(t.warmup) &&
        t.warmup >= 500 &&
        Number.isFinite(t.p95Ms) &&
        t.p95Ms > 0 &&
        t.p95Ms < 10,
    );
  }
  // Human evidence is supplied separately. Never infer rights, contextual accuracy
  // or pronunciation usability from a match count or a source format.
  const review = existsSync(join(root, 'review.json')) ? read('review') : null;
  if (review)
    assert(
      review.datasetVersion === version && review.manifestSha256 === fingerprint(join(dir, 'manifest.json')).sha256,
      'Review belongs to another snapshot',
    );
  const evidence = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
  check('release candidate', !/^(fixture|sample|evaluation)-/i.test(version));
  check(
    'test corpus versions',
    license.ipa?.sha256 === ipaDigest &&
      corpora.every(
        ([url, digest], i) => license.sources?.[i + 2]?.url === url && license.sources[i + 2].sha256 === digest,
      ),
  );
  const expectedSources = manifest.sources?.length === dumps.length + 1 ? [...dumps, skypediaSource] : [...dumps];
  check(
    'source clearance',
    license.distributionAllowed === true &&
      evidence(license.approvedBy) &&
      manifest.sources?.length === expectedSources.length &&
      expectedSources.every(
        (dump, i) =>
          manifest.sources[i]?.sha256 === dump.sha256 &&
          (i < dumps.length ? license.provenance?.sources?.[i]?.sha256 === dump.sha256 : true),
      ) &&
      manifest.sources.every(
        (s: Record<string, unknown>) =>
          s.reviewed === true && evidence(s.url) && evidence(s.license) && evidence(s.sha256),
      ) &&
      evidence(review?.licenseEvidence),
  );
  check('reviewer', evidence(review?.reviewer));
  check('usable IPA', ratio(review?.usableIpaTop10000, 10000, 0.98) && review.usableIpaTop10000 <= ipaKeysTop10000);
  for (const key of ['en-vi', 'vi-en']) {
    const sample = review?.[key];
    check(key + ' reviewed POS', ratio(sample?.correctPos, sample?.total, 0.95));
    check(
      key + ' contextual meanings and order',
      sample?.contextApproved === true && sample?.orderApproved === true && evidence(sample?.evidence),
    );
  }
  for (const browser of ['chrome', 'edge']) {
    const t = review?.warmPopupP95Ms?.[browser];
    check(browser + ' warm popup', Number.isFinite(t) && t > 0 && t < 100);
  }
  check('traffic comparison', evidence(review?.trafficEvidence));
  return { datasetVersion: version, ready: !failures.length, failures };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = qualityCheck(process.argv[2]);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ready) process.exitCode = 1;
}
