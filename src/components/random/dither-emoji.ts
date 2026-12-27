/** Draws an emoji in the site's gold as an ordered-dither image. */
// Bayer 8x8 matrix for ordered dither
const BAYER_8X8 = [
  [ 0, 32,  8, 40,  2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44,  4, 36, 14, 46,  6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [ 3, 35, 11, 43,  1, 33,  9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47,  7, 39, 13, 45,  5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21]
];

const emojiDataUrlCache = new Map<string, string>();

export function ditherEmoji(emoji: string): string {
  if (emojiDataUrlCache.has(emoji)) return emojiDataUrlCache.get(emoji)!;
  if (typeof document === "undefined") return "";

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "";

    ctx.clearRect(0, 0, 64, 64);
    ctx.font = "52px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, 32, 34);

    const imgData = ctx.getImageData(0, 0, 64, 64);
    const data = imgData.data;

    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const idx = (y * 64 + x) * 4;
        const alpha = data[idx + 3] / 255;
        if (alpha < 0.1) {
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 0;
          continue;
        }

        const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255 * alpha;
        const gammaLum = Math.pow(lum, 0.8) * 64;
        const threshold = BAYER_8X8[y % 8][x % 8];

        if (gammaLum > threshold) {
          data[idx] = 201;
          data[idx + 1] = 168;
          data[idx + 2] = 124;
          data[idx + 3] = 191;
        } else {
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 0;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    const dataUrl = canvas.toDataURL();
    emojiDataUrlCache.set(emoji, dataUrl);
    return dataUrl;
  } catch {
    return "";
  }
}
