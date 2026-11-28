/** Colour helpers shared by the exporters. */

export const HEX = /^#[0-9a-fA-F]{6}$/;

/** "#E10F1A" -> [225, 15, 26] */
export function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG contrast ratio of two colours, 1 (identical) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = parseHex(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Normalises "#e10f1a", "E10F1A" or "#abc" to "#E10F1A"; null when it is not a colour. */
export function normalizeHex(text: string): string | null {
  let t = text.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(t)) t = t.split('').map((c) => c + c).join('');
  return /^[0-9a-fA-F]{6}$/.test(t) ? '#' + t.toUpperCase() : null;
}

/**
 * RGB -> CMYK, all in 0..1. The plain conversion with full black generation:
 *   K = 1 - max(R, G, B);  C = (1 - R - K) / (1 - K);  M = (1 - G - K) / (1 - K);  Y = (1 - B - K) / (1 - K)
 * Pure black is K only (0, 0, 0, 1), white is (0, 0, 0, 0). There is no ICC profile: the workshop's RIP does the
 * final colour management. See docs/COLOR.md.
 */
export function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const k = 1 - Math.max(R, G, B);
  if (k >= 1) return [0, 0, 0, 1];
  return [(1 - R - k) / (1 - k), (1 - G - k) / (1 - k), (1 - B - k) / (1 - k), k];
}

export const hexToCmyk = (hex: string) => rgbToCmyk(...parseHex(hex));

/** [0..1] x4 -> whole percents, for labels ("C0 M93 Y88 K12"). */
export const cmykPercent = (hex: string): [number, number, number, number] => hexToCmyk(hex).map((v) => Math.round(v * 100)) as [number, number, number, number];
