import type { InspectedTextItem, PdfRgbColor } from "./pdf-inspector.types";

const BLACK: PdfRgbColor = { red: 0, green: 0, blue: 0 };
const WHITE: PdfRgbColor = { red: 1, green: 1, blue: 1 };
type Pixel = [number, number, number];
type ItemColors = { textColor: PdfRgbColor; backgroundColor: PdfRgbColor };
type ItemBounds = Pick<InspectedTextItem, "left" | "top" | "width" | "height">;

function asRgb(pixel: Pixel): PdfRgbColor {
  return { red: pixel[0] / 255, green: pixel[1] / 255, blue: pixel[2] / 255 };
}

// Composite transparent pixels on white paper, rather than treating RGB=0 as ink.
function readPixel(data: Uint8ClampedArray, offset: number): Pixel {
  const alpha = data[offset + 3] / 255;
  return [0, 1, 2].map((channel) => Math.round(
    data[offset + channel] * alpha + 255 * (1 - alpha),
  )) as Pixel;
}

/** Estimate the paper colour from the most frequent colour around the text.
 * A mean of the border is easily contaminated by dark glyphs or nearby lines. */
export function estimateItemColors(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): ItemColors {
  if (width < 1 || height < 1 || data.length !== width * height * 4) {
    return { textColor: BLACK, backgroundColor: WHITE };
  }

  const ring = Math.max(1, Math.round(Math.min(width, height) * 0.14));
  const step = Math.max(1, Math.floor(Math.sqrt(width * height / 60_000)));
  const histogram = new Map<number, { count: number; sum: Pixel }>();
  const pixels: Pixel[] = [];

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const pixel = readPixel(data, (y * width + x) * 4);
      pixels.push(pixel);
      if (x >= ring && y >= ring && x < width - ring && y < height - ring) continue;
      const key = ((pixel[0] >> 3) << 10) | ((pixel[1] >> 3) << 5) | (pixel[2] >> 3);
      const bin = histogram.get(key) ?? { count: 0, sum: [0, 0, 0] as Pixel };
      bin.count += 1;
      for (let channel = 0; channel < 3; channel += 1) bin.sum[channel] += pixel[channel];
      histogram.set(key, bin);
    }
  }

  const dominant = Array.from(histogram.values()).sort((a, b) => b.count - a.count)[0];
  if (!dominant) return { textColor: BLACK, backgroundColor: WHITE };
  const background = dominant.sum.map((value) => value / dominant.count) as Pixel;
  const contrasting = pixels.map((pixel) => ({
    pixel,
    distance: Math.hypot(
      pixel[0] - background[0], pixel[1] - background[1], pixel[2] - background[2],
    ),
  })).filter(({ distance }) => distance >= 38).sort((a, b) => b.distance - a.distance);
  const strongest = contrasting.slice(0, Math.ceil(contrasting.length * 0.35));
  const foreground = strongest.length
    ? strongest.reduce<Pixel>((total, { pixel }) => [
        total[0] + pixel[0], total[1] + pixel[1], total[2] + pixel[2],
      ], [0, 0, 0]).map((value) => value / strongest.length) as Pixel
    : (background[0] + background[1] + background[2] > 382 ? [0, 0, 0] : [255, 255, 255]) as Pixel;

  return { textColor: asRgb(foreground), backgroundColor: asRgb(background) };
}

/** Only sample canvases whose page render has completed. Coordinates are in CSS pixels. */
export function sampleItemColors(
  canvas: HTMLCanvasElement | null,
  item: ItemBounds,
  cssWidth?: number,
  cssHeight?: number,
): ItemColors {
  if (!canvas) return { textColor: BLACK, backgroundColor: WHITE };
  const context = canvas.getContext("2d");
  const width = cssWidth ?? (Number.parseFloat(canvas.style.width) || canvas.clientWidth);
  const height = cssHeight ?? (Number.parseFloat(canvas.style.height) || canvas.clientHeight);
  if (!context || !width || !height || ![item.left, item.top, item.width, item.height].every(Number.isFinite)) {
    return { textColor: BLACK, backgroundColor: WHITE };
  }
  const ratioX = canvas.width / width;
  const ratioY = canvas.height / height;
  const padding = Math.max(2, Math.min(item.height, item.width) * 0.18);
  const left = Math.max(0, Math.floor((item.left - padding) * ratioX));
  const top = Math.max(0, Math.floor((item.top - padding) * ratioY));
  const right = Math.min(canvas.width, Math.ceil((item.left + item.width + padding) * ratioX));
  const bottom = Math.min(canvas.height, Math.ceil((item.top + item.height + padding) * ratioY));
  if (right <= left || bottom <= top) return { textColor: BLACK, backgroundColor: WHITE };

  const image = context.getImageData(left, top, right - left, bottom - top);
  return estimateItemColors(image.data, image.width, image.height);
}
