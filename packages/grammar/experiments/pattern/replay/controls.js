// Runs inside the shared Passage Card template, after the sample controls are bound.
document.title = 'VocaMori · So sánh pattern';
document.querySelector('h1').textContent = 'Khớp mẫu';
const bar = document.createElement('section');
bar.id = 'cases';
bar.innerHTML = `<div id="navigation">
<button id="prev" aria-label="Câu trước">‹</button>
<select id="examples" aria-label="Chọn văn bản"></select>
<button id="next" aria-label="Câu sau">›</button>
</div>
<div class="status"><label><input id="different" type="checkbox"> Chỉ xem khác biệt</label><span aria-live="polite" id="counter"></span></div>`;
document.querySelector('.stage').prepend(bar);
const examples = $('examples');
let selected,
  variant = 'C';
function updateHint() {
  $('hint').textContent =
    selected.results.fallback && variant !== 'A'
      ? modes[variant] + ' · Có câu dùng kết quả dự phòng của pattern.'
      : modes[variant] + ' · ' + selected.results[variant].length + ' ghi chú đã lưu';
}
$('selection').lang = 'vi';
$('selection').addEventListener('click', updateHint);
const choose = (code) => {
  variant = code;
  for (const item of mode.querySelectorAll('[data-variant]')) {
    const name = item.dataset.variant;
    item.setAttribute('aria-pressed', String(name === code));
    item.querySelector('span').textContent = selected.results[name].length;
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
  updateHint();
};
bindMethods(choose);
examples.onchange = () => {
  selected = runs[Number(examples.value)];
  choose(variant);
};
function filter() {
  const last = examples.value;
  examples.replaceChildren();
  runs.forEach(({ id, text, changed }, i) => {
    if ($('different').checked && !changed) return;
    examples.add(new Option((changed ? '◆ ' : '') + id + ' · ' + Array.from(text).slice(0, 56).join(''), String(i)));
  });
  if ([...examples.options].some((o) => o.value === last)) examples.value = last;
  examples.onchange();
}
$('different').disabled = !runs.some((r) => r.changed);
$('different').onchange = filter;
for (const [name, delta] of [
  ['prev', -1],
  ['next', 1],
]) {
  $(name).onclick = () => {
    examples.selectedIndex = (examples.selectedIndex + delta + examples.length) % examples.length;
    examples.onchange();
  };
}
$('different').checked = !$('different').disabled;
filter();
