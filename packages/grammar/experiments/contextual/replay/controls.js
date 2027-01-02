// Mounted by the local build after the shared Passage Card has initialized.
document.title = 'VocaMori · So sánh contextual';
document.querySelector('h1').textContent = 'Chọn nghĩa';
const stage = document.querySelector('.stage');
const bar = document.createElement('section');
bar.id = 'cases';
bar.innerHTML = `<div id="navigation">
<button id="prev" aria-label="Văn bản trước">‹</button>
<select id="examples" aria-label="Chọn văn bản"></select>
<button id="next" aria-label="Văn bản sau">›</button>
</div>
<div class="status"><select id="subset" aria-label="Lọc văn bản">
<option value="changed">Có khác biệt</option>
<option value="syntaxDiff">contextual và contextual-syntax khác nhau</option>
<option value="pairs">Câu theo cặp</option>
<option value="passages">Đoạn đọc</option>
<option value="all">Tất cả</option></select>
<button id="sibling">Câu cùng cặp</button>
<span aria-live="polite" id="counter"></span></div>`;
stage.prepend(bar);
const detail = document.createElement('details');
detail.id = 'audit';
detail.innerHTML = '<summary>Vì sao có kết quả này?</summary><div></div>';
stage.append(detail);
const examples = $('examples');
const subset = $('subset');
const filters = {
  changed: (r) => r.changed,
  syntaxDiff: (r) => r.syntaxDiff,
  pairs: (r) => !!r.pair,
  passages: (r) => !r.pair,
  all: () => true,
};
let selected,
  variant = 'R';
function updateHint() {
  $('hint').textContent = selected.results.fallback?.[variant]
    ? 'Có câu phải dùng kết quả dự phòng.'
    : modes[variant] + ' · ' + selected.results[variant].length + ' ghi chú đã lưu';
}
$('selection').lang = 'vi';
$('selection').addEventListener('click', updateHint);
function explain() {
  const list = detail.lastElementChild;
  list.replaceChildren();
  const traces = selected.traces?.[variant];
  detail.hidden = !traces;
  if (!traces) return;
  if (!traces.length) list.textContent = 'Không có từ kích hoạt trong văn bản.';
  for (const t of traces) {
    const row = document.createElement('section');
    const title = document.createElement('strong');
    title.textContent =
      (t.sense ? 'Chọn' : 'Bỏ qua') +
      ' · ' +
      t.conceptId +
      ' · “' +
      selected.text.slice(t.trigger.start, t.trigger.end) +
      '”';
    row.append(title);
    for (const value of [
      t.decision,
      ...t.evidence.filter((e) => e.source === 'spaCy').map((e) => 'spaCy · ' + e.detail),
      t.boundary,
      t.template ? 'Mẫu · ' + t.template : '',
    ]) {
      if (!value) continue;
      const line = document.createElement('p');
      line.textContent = value;
      row.append(line);
    }
    list.append(row);
  }
}
function choose(code) {
  variant = code;
  for (const item of mode.querySelectorAll('[data-variant]')) {
    const key = item.dataset.variant;
    item.setAttribute('aria-pressed', String(key === code));
    item.querySelector('span').textContent = selected.results[key].length;
  }
  samples[2] = {
    label: 'đoạn văn',
    custom: true,
    lines: [{ en: selected.text, vi: 'Trang so sánh chỉ phát lại kết quả ngữ pháp đã lưu.' }],
    terms: [],
  };
  preview.analyzeGrammar = () => selected.results[variant];
  renderSample(2);
  $('vocabulary').firstElementChild.textContent = 'Trang so sánh chỉ phát lại ghi chú ngữ pháp.';
  $('selection').textContent = 'Mở lại thẻ';
  $('counter').textContent = examples.selectedIndex + 1 + ' / ' + examples.length;
  $('sibling').hidden = !selected.pair;
  updateHint();
  explain();
}
bindMethods(choose);
examples.onchange = () => {
  selected = runs[Number(examples.value)];
  choose(variant);
};
function filter(last = examples.value) {
  examples.replaceChildren();
  runs.forEach((r, i) => {
    if (!filters[subset.value](r)) return;
    examples.add(
      new Option((r.syntaxDiff ? '◆ ' : '') + r.id + ' · ' + Array.from(r.text).slice(0, 56).join(''), String(i)),
    );
  });
  if ([...examples.options].some((o) => o.value === last)) examples.value = last;
  examples.onchange();
}
for (const option of subset.options) option.disabled = !runs.some(filters[option.value]);
if (subset.selectedOptions[0].disabled) subset.value = 'all';
subset.onchange = () => filter();
$('sibling').onclick = () => {
  const next = String(runs.findIndex((r) => r.pair === selected.pair && r !== selected));
  if (![...examples.options].some((o) => o.value === next)) subset.value = 'pairs';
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
filter();
