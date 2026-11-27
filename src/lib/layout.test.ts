import { describe, expect, it } from 'vitest';
import { computeLayout, missingField, splitBalanced } from './layout';
import { FONTS } from './fonts';
import { choosePaper, plateSizeMm } from './size';
import type { PlateStyle } from './types';

const base: PlateStyle = {
  type: 'mica', lines: 3, mode: 'single', fontId: 'sans', paletteId: 'std', presetId: 'L',
  customW: '24', customH: '12,5', upper: true, autofit: true,
  textColor: '#D6AE3A', frameColor: '#D6AE3A', bgColor: '#7A1417', frameLinked: true,
};
const short = { rank: 'Đại tá', name: 'Trần Văn An', role: 'Chỉ huy trưởng', single: 'Ban tổ chức' };

describe('plate size', () => {
  it('uses the preset sizes in mm', () => {
    expect(plateSizeMm(base)).toEqual({ w: 240, h: 125 });
    expect(plateSizeMm({ ...base, presetId: 'S' })).toEqual({ w: 150, h: 90 });
  });
  it('parses custom cm with a decimal comma', () => {
    expect(plateSizeMm({ ...base, presetId: 'custom', customW: '20,5', customH: '10' })).toEqual({ w: 205, h: 100 });
  });
  it('clamps absurd values', () => {
    expect(plateSizeMm({ ...base, presetId: 'custom', customW: '0', customH: 'abc' }).w).toBe(20);
  });
});

describe('paper choice', () => {
  it('24 x 12.5 single fits A4 landscape', () => {
    expect(choosePaper(240, 125, 'single').short).toBe('A4 ngang');
  });
  it('24 x 12.5 folded needs A3', () => {
    const p = choosePaper(240, 125, 'fold');
    expect(p.needsA3).toBe(true);
  });
  it('15 x 9 folded fits A4 portrait', () => {
    expect(choosePaper(150, 90, 'fold').short).toBe('A4 dọc');
  });
});

describe('auto fit', () => {
  it('keeps the base size for short text', () => {
    const l = computeLayout(base, { ...short, name: 'Lê An' });
    expect(l.notes[0].level).toBe('ok');
    expect(l.lines).toHaveLength(3);
    expect(l.lines.find((x) => x.field === 'name')!.fontSize).toBeCloseTo(l.h * 0.3, 6);
  });
  it('shrinks a long name and reports it', () => {
    const l = computeLayout(base, { ...short, name: 'Nguyễn Thị Hoàng Diệp Quỳnh Anh Thư' });
    const name = l.lines.find((x) => x.field === 'name')!;
    expect(name.fontSize).toBeLessThan(l.h * 0.3);
    expect(l.notes.some((n) => n.field === 'name' && n.level === 'warn')).toBe(true);
  });
  it('wraps a very long role onto two lines', () => {
    const role = 'Phó chỉ huy trưởng kiêm trưởng đoàn công tác kiểm tra liên ngành';
    const l = computeLayout(base, { ...short, role });
    expect(l.lines.filter((x) => x.field === 'role')).toHaveLength(2);
  });
  it('never lets text exceed 80% of the plate width when autofit is on', () => {
    for (const f of FONTS) {
      const l = computeLayout({ ...base, fontId: f.id }, { ...short, name: 'Nguyễn Thị Hoàng Diệp Quỳnh Anh Thư Ngọc' });
      for (const ln of l.lines) {
        expect(ln.text.length * f.k * ln.fontSize).toBeLessThanOrEqual(l.w * 0.8 + 1e-6);
      }
    }
  });
  it('flags overflow instead of shrinking when autofit is off', () => {
    const l = computeLayout({ ...base, autofit: false }, { ...short, name: 'Nguyễn Thị Hoàng Diệp Quỳnh Anh Thư Ngọc' });
    expect(l.notes.some((n) => n.level === 'err')).toBe(true);
  });
  it('lays lines out top to bottom inside the plate', () => {
    const l = computeLayout(base, short);
    const ys = l.lines.map((x) => x.cy);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(ys[0]).toBeGreaterThan(0);
    expect(ys[ys.length - 1]).toBeLessThan(l.h);
  });
});

describe('colours', () => {
  it('mica uses the locked palette and frame follows text', () => {
    const l = computeLayout({ ...base, paletteId: 'blue' }, short);
    expect([l.bg, l.textColor, l.frameColor]).toEqual(['#14357A', '#FFFFFF', '#FFFFFF']);
  });
  it('bronze can use a separate frame colour', () => {
    const l = computeLayout({ ...base, type: 'bronze', frameLinked: false, frameColor: '#FFFFFF' }, short);
    expect([l.bg, l.textColor, l.frameColor]).toEqual(['#7A1417', '#D6AE3A', '#FFFFFF']);
  });
});

describe('helpers', () => {
  it('splits a role close to the middle', () => {
    expect(splitBalanced('PHÓ CHỈ HUY TRƯỞNG - TRƯỞNG ĐOÀN')).toEqual(['PHÓ CHỈ HUY TRƯỞNG', '- TRƯỞNG ĐOÀN']);
  });
  it('detects missing fields', () => {
    expect(missingField(base, { ...short, role: ' ' })).toBe('chức vụ');
    expect(missingField(base, short)).toBeNull();
    expect(missingField({ lines: 1 }, { ...short, single: '' })).toBe('nội dung');
  });
  it('uppercases Vietnamese correctly', () => {
    const l = computeLayout(base, { ...short, name: 'nguyễn thị hoàng diệp' });
    expect(l.lines.find((x) => x.field === 'name')!.text).toBe('NGUYỄN THỊ HOÀNG DIỆP');
  });
  it('every bundled font has full Vietnamese coverage', () => {
    expect(FONTS.filter((f) => !f.vietnameseOk).map((f) => f.id)).toEqual([]);
  });
});
