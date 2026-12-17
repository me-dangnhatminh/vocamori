import { translateFixedUi, type UiLanguage } from '@vocamori/shared';

/** Capture only initial extension markup, keeping saved words and other dynamic content untouched. */
export function createUiLocalizer(root: HTMLElement, ignoreSelector?: string): (language: UiLanguage) => void {
  const texts: Array<{ node: Text; original: string }> = [];
  const attributes: Array<{ element: Element; name: string; original: string }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const original = node.data;
    if (ignoreSelector && node.parentElement?.closest(ignoreSelector)) continue;
    if (node.parentElement?.tagName === 'OPTION' && !node.parentElement.hasAttribute('value')) continue;
    if (translateFixedUi(original, 'en') !== translateFixedUi(original, 'vi')) texts.push({ node, original });
  }
  for (const element of root.querySelectorAll('[aria-label], [title], [placeholder]')) {
    if (ignoreSelector && element.closest(ignoreSelector)) continue;
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const original = element.getAttribute(name);
      if (original && translateFixedUi(original, 'en') !== translateFixedUi(original, 'vi'))
        attributes.push({ element, name, original });
    }
  }
  return (language) => {
    for (const { node, original } of texts) node.data = translateFixedUi(original, language);
    for (const { element, name, original } of attributes)
      element.setAttribute(name, translateFixedUi(original, language));
    document.documentElement.lang = language;
  };
}
