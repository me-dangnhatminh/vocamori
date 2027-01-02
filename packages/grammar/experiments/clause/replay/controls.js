// The shared Passage Card handles tab navigation, selection and source highlights.
document.title = 'VocaMori · So sánh theo mệnh đề';
document.querySelector('h1').textContent = 'Mệnh đề';
const stage = document.querySelector('.stage');
stage.insertAdjacentHTML(
  'afterbegin',
  `
  <section id="cases" aria-label="Văn bản">
    <div id="navigation">
      <button id="prev" aria-label="Văn bản trước">‹</button>
      <select id="examples" aria-label="Chọn văn bản"></select>
      <button id="next" aria-label="Văn bản sau">›</button>
    </div>
    <div class="status">
      <select id="subset" aria-label="Lọc văn bản"></select>
      <button id="sibling">Câu cùng cặp</button>
      <span aria-live="polite" id="counter"></span>
    </div>
  </section>`,
);
stage.insertAdjacentHTML(
  'afterend',
  `
  <aside aria-label="Chẩn đoán">
    <section id="peers"><h2></h2><div></div></section>
    <details id="audit"><summary>Dấu vết quyết định</summary><div></div></details>
  </aside>`,
);
const examples = $('examples');
const subset = $('subset');
let selected,
  variant = 'L';

function append(parent, tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  parent.append(item);
  return item;
}
function fragment({ start, end }) {
  return selected.text.slice(start, end);
}
function ranges(spans) {
  return spans.map(({ start, end }) => '[' + start + ', ' + end + ')').join(' ');
}
function sameSignal(code) {
  return 'ARL'.includes(code) ? 'ARL' : 'CSY';
}
function compareNotes() {
  const group = sameSignal(variant);
  $('peers').firstElementChild.textContent =
    group === 'ARL' ? 'Đối chiếu · Chỉ dùng luật' : 'Đối chiếu · Luật và cú pháp';
  const list = $('peers').lastElementChild;
  list.replaceChildren();
  for (const key of group) {
    if (key === variant) continue;
    const notes = selected.results[key];
    const row = append(list, 'details', '');
    const title = append(row, 'summary', modes[key]);
    const identical = selected.keys[key] === selected.keys[variant];
    const failure = selected.results.fallback?.[key];
    append(title, 'span', identical ? 'Giống nhau' : 'Khác · ' + notes.length + ' ghi chú');
    row.open = !identical || !!failure;
    if (failure) append(row, 'p', 'Dùng dự phòng · ' + failure);
    if (!notes.length) append(row, 'p', 'Không có ghi chú.');
    for (const note of notes) {
      append(row, 'strong', note.spans.map(fragment).join(' … ')).lang = 'en';
      append(row, 'small', note.pattern + ' · ' + ranges(note.spans));
      append(row, 'p', note.explanation);
    }
  }
}

function showRoles(row, roles, words) {
  const fields = append(row, 'dl', '');
  const word = (index) => words[index] ?? '—';
  for (const [label, value] of [
    ['Chủ ngữ', word(roles.subject)],
    ['Vị ngữ', word(roles.predicate)],
    ['Trợ động từ', roles.auxiliaries.map(word).join(' ')],
    ['Chi phối', word(roles.governor)],
    ['Động từ', word(roles.verb)],
    ['Tân ngữ', word(roles.object)],
    ['Bổ ngữ', roles.complement],
    [
      'Dạng câu',
      [roles.question ? 'Hỏi' : 'Kể', roles.wh, roles.inverted && 'đảo ngữ', roles.negative && 'phủ định']
        .filter(Boolean)
        .join(' · '),
    ],
  ]) {
    append(fields, 'dt', label);
    append(fields, 'dd', value || '—');
  }
}

function explain() {
  const detail = $('audit');
  const list = detail.lastElementChild;
  list.replaceChildren();
  const traces = selected.traces?.[variant];
  detail.hidden = !traces;
  if (!traces) return;
  if (!traces.length) list.textContent = 'Không có từ kích hoạt trong văn bản.';
  for (const t of traces) {
    const row = append(list, 'section', '');
    const status = t.failure === 'span' ? 'Lỗi vùng tô' : t.sense ? 'Chọn' : 'Bỏ qua';
    append(row, 'strong', status + ' · ' + t.conceptId + ' · “' + fragment(t.trigger) + '”');
    if (t.alternatives?.length) append(row, 'p', 'Các nghĩa · ' + t.alternatives.join(' / '));
    if (t.roles) showRoles(row, t.roles, selected.words[t.sentence]);
    append(row, 'p', [t.sense || t.failure, t.decision].filter(Boolean).join(' · '));
    if (t.evidence?.length) {
      const evidence = append(row, 'details', '');
      append(evidence, 'summary', 'Căn cứ (' + t.evidence.length + ')');
      for (const e of t.evidence) {
        append(
          evidence,
          'p',
          [e.source, e.detail, e.for && 'Ủng hộ ' + e.for, e.against?.length && 'Loại ' + e.against.join(', ')]
            .filter(Boolean)
            .join(' · '),
        );
      }
    }
    if (t.spans?.length) append(row, 'p', 'Vùng tô · ' + t.spans.map(fragment).join(' … ') + ' ' + ranges(t.spans));
    if (t.spanError || t.boundary) append(row, 'p', t.spanError || t.boundary);
    if (t.template) append(row, 'p', 'Mẫu · ' + t.template);
  }
}

function updateHint() {
  const reason = selected.results.fallback?.[variant];
  $('hint').textContent =
    modes[variant] +
    ' · ' +
    (reason ? 'Dùng dự phòng · ' + reason : selected.results[variant].length + ' ghi chú đã lưu');
}
$('selection').lang = 'vi';
$('selection').addEventListener('click', updateHint);
function choose(code) {
  variant = code;
  for (const item of mode.querySelectorAll('[data-variant]')) {
    const key = item.dataset.variant;
    item.setAttribute('aria-pressed', String(key === code));
    item.querySelector('span').textContent = selected.results[key].length;
  }
  const message = 'Trang so sánh chỉ phát lại ghi chú ngữ pháp đã lưu.';
  samples[2] = { label: 'đoạn văn', custom: true, lines: [{ en: selected.text, vi: message }], terms: [] };
  preview.analyzeGrammar = () => selected.results[variant];
  renderSample(2);
  $('vocabulary').firstElementChild.textContent = message;
  $('selection').textContent = 'Mở lại thẻ';
  $('counter').textContent = examples.selectedIndex + 1 + ' / ' + examples.length;
  $('sibling').hidden = !selected.pair;
  updateHint();
  compareNotes();
  explain();
}
bindMethods(choose);
examples.onchange = () => {
  selected = runs[Number(examples.value)];
  choose(variant);
};

// Compare the ordered reader-visible fields, ignoring JSON property order.
for (const run of runs) {
  run.keys = {};
  for (const key of Object.keys(modes)) {
    run.keys[key] = JSON.stringify(
      run.results[key].map((n) => [n.conceptId, n.pattern, n.explanation, ranges(n.spans)]),
    );
  }
  run.changed = new Set(Object.values(run.keys)).size > 1;
}
const filters = new Map();
function addFilter(key, name, matches) {
  const indices = runs.flatMap((r, i) => (matches(r) ? [i] : []));
  filters.set(key, indices);
  const option = new Option(name + ' (' + indices.length + ')', key);
  option.disabled = !indices.length;
  subset.add(option);
}
for (const [a, b] of ['LR', 'YS', 'LA', 'YC', 'YL']) {
  addFilter(a + b, modes[a] + ' ≠ ' + modes[b], (r) => r.keys[a] !== r.keys[b]);
}
addFilter('changed', 'Có khác biệt', (r) => r.changed);
for (const concept of ['purpose', 'present-perfect']) {
  addFilter(concept, 'Có ghi chú · ' + concept, (r) =>
    Object.keys(modes).some((key) => r.results[key].some((note) => note.conceptId === concept)),
  );
}
if (runs[0].traces) {
  for (const [kind, name] of [
    ['role', 'Thiếu vai trò'],
    ['abstention', 'Bỏ qua'],
    ['span', 'Lỗi vùng tô'],
  ]) {
    addFilter(kind, 'Mệnh đề · ' + name, (r) =>
      ['L', 'Y'].some((key) => r.traces[key].some((t) => t.failure === kind)),
    );
  }
}
addFilter('pairs', 'Câu theo cặp', (r) => r.pair);
addFilter('passages', 'Đoạn đọc', (r) => !r.pair);
addFilter('fallback', 'Có dự phòng', (r) => Object.keys(r.results.fallback ?? {}).length);
addFilter('all', 'Tất cả', () => true);

function filter(last = Number(examples.value)) {
  const indices = filters.get(subset.value);
  examples.replaceChildren(
    ...indices.map((i) => {
      const r = runs[i];
      return new Option(r.id + ' · ' + Array.from(r.text).slice(0, 56).join(''), String(i));
    }),
  );
  if (indices.includes(last)) examples.value = String(last);
  examples.onchange();
}
subset.onchange = () => filter();
$('sibling').onclick = () => {
  const next = runs.findIndex((r) => r.pair === selected.pair && r !== selected);
  if (!filters.get(subset.value).includes(next)) subset.value = 'pairs';
  filter(next);
};
for (const [name, delta] of [
  ['prev', -1],
  ['next', 1],
]) {
  $(name).onclick = () => {
    examples.selectedIndex = (examples.selectedIndex + delta + examples.length) % examples.length;
    examples.onchange();
  };
}
subset.value = [...subset.options].find((option) => !option.disabled).value;
filter();
