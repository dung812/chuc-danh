/** File names inside a ZIP: "01-Nguyen-Van-An.pdf". ASCII only (any zip tool, any Windows), never the same name twice. */

/** "Nguyễn Thị Hoàng Diệp" -> "Nguyen-Thi-Hoang-Diep". */
export function asciiSlug(text: string, max = 50): string {
  const s = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return s || 'bang';
}

/** `index` is 0-based. The number has at least 2 digits and as many as the biggest index needs; it also keeps names unique. */
export function zipEntryName(name: string, index: number, count: number, ext: string): string {
  const width = Math.max(2, String(count).length);
  return `${String(index + 1).padStart(width, '0')}-${asciiSlug(name)}.${ext}`;
}
