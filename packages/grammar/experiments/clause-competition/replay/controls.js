document.title = 'VocaMori · Phân biệt nghĩa';
document.querySelector('h1').textContent = 'Phân biệt nghĩa';
const stage = document.querySelector('.stage');
stage.insertAdjacentHTML(
  'afterbegin',
  `
 <section id="cases" aria-label="Văn bản">
 <div id="navigation">
  <button id="prev" aria-label="Trước">‹</button>
  <select id="examples" aria-label="Chọn văn bản"></select>
  <button id="next" aria-label="Sau">›</button>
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
 <aside id="competition" aria-label="Đối chiếu">
  <section id="peers"><h2></h2><div></div></section>
  <details id="audit"><summary>Các cách hiểu đã xét</summary><div></div></details>
 </aside>`,
);
const examples = $('examples'),
  subset = $('subset');
let selected,
  variant = 'DM';
const names = { A: 'Khớp mẫu', R: 'Ngữ cảnh', L: 'Clause', D: 'Chọn nghĩa', M: 'Từ loại', DM: 'Cả hai' };
const comparisons = [
  ['DM', 'L'],
  ['DM', 'M'],
  ['DM', 'D'],
  ['D', 'L'],
  ['M', 'L'],
  ['DM', 'A'],
  ['DM', 'R'],
];
const excerpt = (s) => selected.text.slice(s.start, s.end);
function line(parent, tag, value) {
  const el = document.createElement(tag);
  el.textContent = value;
  parent.append(el);
  return el;
}
function describe() {
  const box = $('peers').querySelector('div');
  box.replaceChildren();
  $('peers').querySelector('h2').textContent = 'So với ' + names[variant];
  for (const key of ['L', 'D', 'M', 'DM', 'R', 'A']) {
    if (key === variant) continue;
    const same = selected.keys[key] === selected.keys[variant];
    const el = line(box, 'details', '');
    const summary = line(el, 'summary', names[key]);
    const notes = selected.results[key];
    line(summary, 'span', same ? 'Giống nhau' : 'Khác · ' + notes.length + ' ghi chú');
    line(el, 'small', modes[key]);
    if (!notes.length) line(el, 'p', 'Không có ghi chú.');
    for (const n of notes) {
      line(el, 'strong', n.spans.map(excerpt).join(' … '));
      line(el, 'small', n.pattern);
      line(el, 'p', n.explanation);
    }
  }
  const audit = $('audit'),
    choices = selected.traces?.[variant];
  audit.hidden = !choices?.length;
  const detail = audit.querySelector('div');
  detail.replaceChildren();
  for (const c of choices ?? []) {
    const row = line(detail, 'section', '');
    const picked = c.readings.find((x) => x.sense === c.selected);
    line(
      row,
      'strong',
      excerpt(c.cue.trigger) +
        ' · ' +
        (picked ? (picked.conceptId ?? 'Loại') + ' · ' + picked.sense : 'Chưa đủ căn cứ'),
    );
    line(row, 'p', c.reason);
    for (const r of c.readings) {
      const part = line(row, 'details', '');
      line(part, 'summary', (picked === r ? '✓ ' : '') + r.sense);
      for (const s of r.support) line(part, 'p', 'Ủng hộ · ' + s);
      for (const s of r.against) line(part, 'p', 'Phản chứng · ' + s);
    }
  }
}
function hint() {
  $('hint').textContent = names[variant] + ' · ' + selected.results[variant].length + ' ghi chú đã lưu';
}
$('selection').addEventListener('click', hint);
function choose(code) {
  variant = code;
  for (const b of mode.querySelectorAll('[data-variant]')) {
    b.setAttribute('aria-pressed', String(b.dataset.variant === variant));
    b.querySelector('span').textContent = selected.results[b.dataset.variant].length;
  }
  const message = 'Bản thử này chỉ phát lại ghi chú ngữ pháp.';
  samples[2] = { label: 'đoạn văn', custom: true, lines: [{ en: selected.text, vi: message }], terms: [] };
  preview.analyzeGrammar = () => selected.results[variant];
  renderSample(2);
  $('vocabulary').firstElementChild.textContent = message;
  $('selection').textContent = 'Mở lại thẻ';
  $('counter').textContent = examples.selectedIndex + 1 + ' / ' + examples.length;
  $('sibling').hidden = !selected.pair;
  hint();
  describe();
}
bindMethods(choose);
for (const b of mode.querySelectorAll('[data-variant]')) {
  b.firstChild.textContent = names[b.dataset.variant];
  b.setAttribute('aria-label', names[b.dataset.variant] + ' · ' + modes[b.dataset.variant]);
}
examples.onchange = () => {
  selected = runs[Number(examples.value)];
  choose(variant);
};
const competitionGroups = new Map();
function groupFor(code, label, test) {
  const indices = runs.flatMap((r, i) => (test(r) ? [i] : []));
  const option = new Option(label + ' (' + indices.length + ')', code);
  option.disabled = !indices.length;
  subset.add(option);
  competitionGroups.set(code, indices);
}
for (const r of runs) {
  r.keys = Object.fromEntries(
    Object.keys(modes).map((k) => [
      k,
      JSON.stringify(
        r.results[k].map((n) => [n.conceptId, n.pattern, n.explanation, n.spans.map((s) => [s.start, s.end])]),
      ),
    ]),
  );
  r.changed = new Set(Object.values(r.keys)).size > 1;
}
for (const [a, b] of comparisons) groupFor(a + '-' + b, names[a] + ' ≠ ' + names[b], (r) => r.keys[a] !== r.keys[b]);
groupFor('changed', 'Có khác biệt', (r) => r.changed);
groupFor('blank', 'Cả hai · Không ghi chú', (r) => !r.results.DM.length);
groupFor('uncertain', 'Cả hai · Chưa phân xử', (r) => r.traces?.DM.some((c) => c.selected === null));
groupFor('pairs', 'Câu theo cặp', (r) => r.pair);
groupFor('passages', 'Đoạn đọc', (r) => !r.pair);
groupFor('all', 'Tất cả', () => true);
function showGroup(last = Number(examples.value)) {
  const rows = competitionGroups.get(subset.value);
  examples.replaceChildren(
    ...rows.map((i) => new Option(runs[i].id + ' · ' + Array.from(runs[i].text).slice(0, 60).join(''), String(i))),
  );
  if (rows.includes(last)) examples.value = String(last);
  examples.onchange();
}
subset.onchange = () => showGroup();
$('sibling').onclick = () => {
  const i = runs.findIndex((r) => r.pair === selected.pair && r !== selected);
  if (!competitionGroups.get(subset.value).includes(i)) subset.value = 'pairs';
  showGroup(i);
};
for (const [key, d] of [
  ['prev', -1],
  ['next', 1],
])
  $(key).onclick = () => {
    examples.selectedIndex = (examples.selectedIndex + d + examples.length) % examples.length;
    examples.onchange();
  };
subset.value = [...subset.options].find((o) => !o.disabled).value;
showGroup();
