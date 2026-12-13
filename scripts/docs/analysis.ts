import type { Operation } from './api';
import { fileRefs, unique, type DocIndex, type Entry } from './index';
import { conflictsPath, openapiPath, requirementsPath, traceabilityPath } from './repository';

export function trace(index: DocIndex, id: string) {
  const entity = index.entries.get(id);
  const criteria = [...index.entries.values()].filter((ac) => ac.kind === 'acceptance-criterion' && ac.feature === id);
  const ids = new Set([id, ...criteria.map((ac) => ac.id)]);
  const rows = index.rows.filter((row) => row.ids.some((key) => ids.has(key)));
  const unmapped = criteria.filter((ac) => !rows.some((row) => row.ids.includes(ac.id)));
  return {
    entity,
    citedEvidence: rows,
    unmapped,
    candidateEvidence:
      entity?.kind === 'acceptance-criterion' && !rows.length
        ? index.rows.filter((row) =>
            row.ids.some((key) => key.startsWith('REQ-') && index.entries.get(key)?.ids.includes(entity.feature ?? '')),
          )
        : [],
    verification: 'not-run',
  };
}

export function conflicts(index: DocIndex, feature?: string, openOnly = false) {
  return [...index.entries.values()].filter(
    (entry) =>
      entry.kind === 'conflict' &&
      (!openOnly || entry.status === 'open') &&
      (!feature || entry.ids.includes(feature) || index.entries.get(feature)?.ids.includes(entry.id)),
  );
}

function intersects(reference: string, file: string) {
  return (
    reference === file || (reference.endsWith('/') && file.startsWith(reference)) || file.startsWith(reference + '/')
  );
}

export function impact(index: DocIndex, inputFiles: string[]) {
  const files = unique(inputFiles);
  const matches = [...index.entries.values()].filter((entry) =>
    files.some(
      (file) =>
        (file === entry.source.file && ['feature', 'adr', 'document'].includes(entry.kind)) ||
        entry.paths.some((path) => intersects(path, file)),
    ),
  );
  const evidenceRows = index.rows.filter((row) =>
    files.some((file) => [...row.paths, ...row.tests].some((path) => intersects(path, file))),
  );
  const ids = unique([...matches.map((entry) => entry.id), ...evidenceRows.flatMap((row) => row.ids)]);
  const requirements = ids
    .map((id) => index.entries.get(id))
    .filter((entry): entry is Entry => entry?.kind === 'requirement');
  const features = unique([
    ...matches.filter((entry) => entry.kind === 'feature').map((entry) => entry.id),
    ...requirements.flatMap((entry) => entry.ids.filter((id) => id.startsWith('FEAT-'))),
    ...ids.filter((id) => index.entries.get(id)?.kind === 'feature'),
  ]);
  const review = new Map<string, Set<string>>();
  const suggest = (file: string, reason: string) => {
    if (!review.has(file)) review.set(file, new Set());
    review.get(file)?.add(reason);
  };
  for (const feature of features) suggest(index.entries.get(feature).source.file, 'Related feature specification');
  if (requirements.length) suggest(requirementsPath, 'Related product requirements');
  if (evidenceRows.length) suggest(traceabilityPath, 'Related traceability evidence');
  for (const file of files) {
    if (/^apps\/web\/src\/app\/api\/.+\/route\.ts$/.test(file))
      suggest(openapiPath, 'Review if the HTTP contract changes');
    if (file === 'packages/shared/src/preferences/index.ts') {
      suggest('docs/contracts/preferences.schema.json', 'Review if preference keys or values change');
    }
    if (file.startsWith('supabase/migrations/') || file === 'apps/web/src/types/database.ts') {
      suggest('docs/architecture/data-model.md', 'Review if the database contract changes');
      suggest('apps/web/src/types/database.ts', 'Review if the database contract changes');
    }
  }
  const relatedConflicts = unique([
    ...matches.filter((entry) => entry.kind === 'conflict' && entry.status === 'open'),
    ...features.flatMap((feature) => conflicts(index, feature, true)),
  ]);
  return {
    files,
    features,
    requirements: requirements.map((entry) => entry.id),
    references: matches.map(({ id, kind, source }) => ({ id, kind, source })),
    traceability: evidenceRows.map(({ ids, source }) => ({ ids, source })),
    review: [...review].map(([file, reasons]) => ({ file, reasons: [...reasons] })),
    suggestedTests: unique(evidenceRows.flatMap((row) => row.tests)),
    relatedConflicts: relatedConflicts.map(({ id, source, severity }) => ({ id, source, severity })),
  };
}

export function context(index: DocIndex, entities: Entry[], operations: Operation[], limit: number) {
  const attached = unique(entities.flatMap(({ id, feature, ids }) => [id, feature, ...ids]).filter(Boolean));
  const features = unique(
    entities.flatMap(({ id, kind, feature, ids }) =>
      kind === 'feature' ? [id] : feature ? [feature] : ids.filter((id) => index.entries.get(id)?.kind === 'feature'),
    ),
  );
  const related = features.map((id) => index.entries.get(id));
  const featureWide = entities.some((entity) => entity.kind === 'feature');
  const citedEvidence = unique(entities.flatMap(({ id }) => trace(index, id).citedEvidence));
  const ids = unique([
    ...attached,
    ...citedEvidence.flatMap((row) => row.ids),
    ...related.flatMap((entry) => entry.ids.filter((id) => id.startsWith('ADR-') || featureWide)),
  ]);
  const display = (kind: string) =>
    ids
      .map((id) => index.entries.get(id))
      .filter((entry) => entry?.kind === kind)
      .map(({ id, source, text }) => ({ id, source, text }))
      .slice(0, limit);
  const passages = index.passages.filter((item) => related.some((feature) => item.source.file === feature.source.file));
  const paths = unique([...entities.flatMap(({ paths }) => paths), ...citedEvidence.flatMap((row) => row.paths)]);
  const relatedApi = operations.filter(
    ({ path, routeFile }) =>
      (routeFile && paths.includes(routeFile)) ||
      entities.some(({ text }) => text.includes(path) && !text.includes(path + '/')),
  );
  const featureContracts = passages
    .filter(({ heading }) => /Related .*Contracts/i.test(heading))
    .flatMap(({ text, source }) =>
      fileRefs(text, source.file)
        .filter((path) => path.startsWith('docs/contracts/'))
        .map((file) => ({ file, source })),
    );
  const notes = passages.filter(
    ({ heading, text }) => /Known Gaps|Open Questions/i.test(heading) && !text.startsWith('#'),
  );
  const relevant = unique([
    ...features.flatMap((feature) => conflicts(index, feature, true)),
    ...conflicts(index, undefined, true).filter((entry) =>
      entry.ids.some((id) => ids.includes(id) && id.startsWith('REQ-')),
    ),
  ]);
  const specTests = passages
    .filter(({ heading }) => /Test References/i.test(heading))
    .flatMap(({ text, source }) => fileRefs(text, source.file).map((file) => ({ file, source })));
  return {
    subjects: entities.map(({ id, kind, text, description, source, status }) => ({
      id,
      kind,
      text,
      description,
      source,
      status,
    })),
    features,
    requirements: display('requirement'),
    businessRules: display('business-rule'),
    acceptanceCriteria: featureWide
      ? [...index.entries.values()]
          .filter((entry) => entry.kind === 'acceptance-criterion' && features.includes(entry.feature ?? ''))
          .map(({ id, source, text }) => ({ id, source, text }))
          .slice(0, limit)
      : display('acceptance-criterion'),
    decisions: display('adr'),
    featureContractReferences: featureContracts.slice(0, limit),
    operations: relatedApi.slice(0, limit),
    implementation: paths
      .filter((path) => !path.startsWith('docs/') && !specTests.some((test) => test.file === path))
      .slice(0, limit),
    traceability: citedEvidence.map(({ ids, source, tests }) => ({ ids, source, tests })).slice(0, limit),
    featureTestReferences: specTests.slice(0, limit),
    openConflicts: relevant.slice(0, limit),
    notes: notes.slice(0, limit),
    readFirst: unique([
      ...entities.map((entry) => entry.source.file),
      ...related.map((entry) => entry.source.file),
      requirementsPath,
      conflictsPath,
      traceabilityPath,
    ]),
  };
}

export function search(index: DocIndex, query: string, type: string | undefined, limit: number) {
  const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const words = unique(normalize(query).trim().split(/\s+/));
  const entries = [...index.entries.values()].map(({ id, kind, text, description, source }) => ({
    id,
    kind,
    text,
    description,
    source,
    heading: '',
  }));
  const defined = new Set(entries.map(({ source }) => `${source.file}:${source.line}`));
  const passages = index.passages
    .filter(({ source }) => !defined.has(`${source.file}:${source.line}`))
    .map((passage) => ({ ...passage, id: '', kind: 'passage', description: undefined }));
  return [...entries, ...passages]
    .flatMap((hit) => {
      if (type && hit.kind !== type) return [];
      const text = normalize(`${hit.id} ${hit.heading} ${hit.text} ${hit.description ?? ''} ${hit.source.file}`);
      if (!words.every((word) => text.includes(word))) return [];
      const score =
        (normalize(hit.id) === normalize(query) ? 100 : 0) +
        (hit.id ? 3 : 0) +
        (normalize(hit.text).includes(normalize(query)) ? 2 : 0);
      return [{ hit, score }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ hit }) => ({ ...hit, text: hit.text.trim().slice(0, 420) }));
}
