/** PNG output: pixel size from millimetres and dpi, the dpi written into the file, guard against canvases a browser refuses. */

/** Largest side and area a canvas is trusted with (Chrome allows 16384 px per side and 268 million px). */
export const MAX_PNG_SIDE = 16384;
export const MAX_PNG_PIXELS = 200_000_000;

export class PngError extends Error {
  name = 'PngError';
}

export const pixelsFor = (mm: number, dpi: number): number => Math.round((mm * dpi) / 25.4);

export function checkPngSize(wMm: number, hMm: number, dpi: number): { w: number; h: number } {
  const w = pixelsFor(wMm, dpi);
  const h = pixelsFor(hMm, dpi);
  if (w > MAX_PNG_SIDE || h > MAX_PNG_SIDE || w * h > MAX_PNG_PIXELS) {
    throw new PngError(`Ảnh ${w} × ${h} điểm ảnh quá lớn để tạo trong trình duyệt. Hãy chọn 300 DPI hoặc dùng PDF/SVG.`);
  }
  return { w, h };
}

let crcTable: Uint32Array | undefined;
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Writes the resolution into a PNG (pHYs chunk, pixels per metre) so Word, Canva and print software place it at its real size. */
export function injectDpi(png: Uint8Array, dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(4 + 4 + 9 + 4);
  const v = new DataView(chunk.buffer);
  v.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  v.setUint32(8, ppm);
  v.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  v.setUint32(17, crc32(chunk.subarray(4, 17)));
  // signature (8) + IHDR chunk (4 + 4 + 13 + 4 = 25): the pHYs chunk goes right after it
  const at = 33;
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, at), 0);
  out.set(chunk, at);
  out.set(png.subarray(at), at + chunk.length);
  return out;
}

/** Reads width, height and dpi back from a PNG (used by the tests and to verify downloads). */
export function readPngInfo(png: Uint8Array): { w: number; h: number; dpi: number | null } {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let dpi: number | null = null;
  for (let i = 8; i + 8 <= png.length; ) {
    const len = v.getUint32(i);
    const type = String.fromCharCode(...png.subarray(i + 4, i + 8));
    if (type === 'pHYs') dpi = Math.round(v.getUint32(i + 8) * 0.0254);
    i += 12 + len;
  }
  return { w: v.getUint32(16), h: v.getUint32(20), dpi };
}

/** SVG text -> PNG bytes at the given dpi. The SVG must not need fonts from the page (use outlined text). Browser only. */
export async function svgToPng(svg: string, wMm: number, hMm: number, dpi: number): Promise<Uint8Array> {
  const { w, h } = checkPngSize(wMm, hMm, dpi);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PngError('Trình duyệt không tạo được ảnh. Hãy thử 300 DPI.');
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new PngError('Trình duyệt không tạo được ảnh. Hãy thử 300 DPI.');
    return injectDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
  } finally {
    URL.revokeObjectURL(url);
  }
}
