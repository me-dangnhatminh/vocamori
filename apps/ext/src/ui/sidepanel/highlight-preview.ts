const MIN_TEXT_CONTRAST = 4.5;

function relativeLuminance(red: number, green: number, blue: number): number {
  const linearize = (channel: number) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
}

function contrast(first: number, second: number): number {
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function createHighlightPreviewContrast(mark: HTMLElement, surface: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });

  return () => {
    delete mark.dataset.previewInk;
    if (!context) return false;

    const base = getComputedStyle(surface).backgroundColor;
    const style = getComputedStyle(mark);
    const { color, backgroundColor, opacity } = style;
    const sample = (paint: string, alpha: number) => {
      context.globalAlpha = 1;
      context.fillStyle = base;
      context.fillRect(0, 0, 1, 1);
      context.globalAlpha = alpha;
      context.fillStyle = paint;
      context.fillRect(0, 0, 1, 1);
      const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
      return relativeLuminance(red, green, blue);
    };

    // The shared Soft style fades the entire mark, including its background.
    const alpha = Number(opacity);
    const background = sample(backgroundColor, alpha);
    const foreground = sample(color, alpha);
    if (contrast(foreground, background) >= MIN_TEXT_CONTRAST) return false;

    const opaqueBackground = alpha === 1 ? background : sample(backgroundColor, 1);
    mark.dataset.previewInk = contrast(0, opaqueBackground) >= contrast(1, opaqueBackground) ? 'black' : 'white';
    return true;
  };
}
