import { analyzeGrammar, normalize, type Note } from '../src/index.ts';

// Split only at span boundaries, keeping whitespace, repeated phrases and apostrophes intact.
function renderText(source: HTMLElement, text: string, notes: Note[]) {
  source.replaceChildren();
  const boundaries = new Set([0, text.length]);
  for (const note of notes) {
    for (const { start, end } of note.spans) {
      boundaries.add(start);
      boundaries.add(end);
    }
  }
  let offset = 0;
  for (const end of Array.from(boundaries).sort((a, b) => a - b)) {
    if (end === 0) continue;
    const chunk = document.createElement('span');
    chunk.dataset.offset = String(offset);
    chunk.textContent = text.slice(offset, end);
    source.append(chunk);
    offset = end;
  }
}

function attach(submit: (text: string) => void) {
  const edit = document.querySelector<HTMLButtonElement>('#custom')!;
  const dialog = document.querySelector<HTMLDialogElement>('#editor')!;
  const input = dialog.querySelector('textarea')!;
  edit.hidden = false;
  edit.onclick = () => {
    dialog.showModal();
    input.focus();
  };
  dialog.querySelector('form')!.onsubmit = (event) => {
    event.preventDefault();
    const text = normalize(input.value);
    if (!text.length || text.length > 2000) {
      input.setCustomValidity('Vui lòng nhập đoạn tiếng Anh dài từ 1 đến 2.000 ký tự.');
      input.reportValidity();
      return;
    }
    dialog.close();
    submit(text);
  };
  input.oninput = () => input.setCustomValidity('');
  dialog.querySelector<HTMLButtonElement>('#cancel')!.onclick = () => dialog.close();
}

Object.assign(window, { grammarPreview: { analyzeGrammar, renderText, attach } });
