import { methodNames, type methods } from './methods.ts';

// Offline pages embed the same labels and keep the original prediction keys.
export function methodControls(arms: readonly (keyof typeof methods)[]) {
  return namedControls(methodNames(arms));
}

export function namedControls(names: Record<string, string>) {
  return `const modes=${JSON.stringify(names)};
const mode = document.querySelector('.switch');
mode.setAttribute('aria-label', 'Phương pháp nhận diện');
function bindMethods(choose) {
  for (const button of mode.children) button.hidden = true;
  for (const [code, name] of Object.entries(modes)) {
    const item = document.createElement('button');
    item.dataset.variant = code;
    item.title = name + ' · ' + code;
    item.textContent = name;
    item.append(document.createElement('span'));
    item.onclick = () => choose(code);
    mode.append(item);
  }
}`;
}
