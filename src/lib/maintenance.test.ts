import { describe, expect, it } from 'vitest';
import { useStore, moveItem } from '../store';
import { hasOwnBack, mergeBack } from './back';
import { defaultStyle } from './defaults';
import { nupOf, totalPages } from './export';
import { computeLayout } from './layout';
import { nupGrid, nupSheet, pageCount, planPages, type SheetOptions } from './sheet';
import { addRecent, DEFAULT_ROLES, MAX_RECENT, roleSuggestions } from './suggest';
import type { PlateContent, PlateStyle } from './types';

const none: SheetOptions = { foldLine: false, crop: false, bleed: false };
const content: PlateContent = { rank: 'Đại tá', name: 'Lê An', role: 'Chỉ huy trưởng', single: 'Ban tổ chức' };
const card: PlateStyle = { ...defaultStyle, presetId: 'custom', customW: '9', customH: '5,4' }; // 90 x 54 mm
const layoutOf = (style: PlateStyle = card, c: Partial<PlateContent> = {}) => computeLayout(style, { ...content, ...c });

describe('"Mặt sau khác mặt trước"', () => {
  it('an empty back box takes the front text, a typed one replaces it', () => {
    const back: PlateContent = { rank: '', name: '  ', role: 'Khách mời', single: '' };
    expect(mergeBack(content, back)).toEqual({ ...content, role: 'Khách mời' });
    expect(mergeBack(content, { rank: '', name: '', role: '', single: '' })).toEqual(content);
  });
  it('only a Mica "2 mặt" plate that asks for it has a back of its own', () => {
    const s = { type: 'mica' as const, mode: 'duplex' as const, backSame: false };
    expect(hasOwnBack(s)).toBe(true);
    expect(hasOwnBack({ ...s, backSame: true })).toBe(false);
    expect(hasOwnBack({ ...s, mode: 'double' })).toBe(false);
    expect(hasOwnBack({ ...s, type: 'bronze' })).toBe(false); // bronze is always 1 mặt
  });
  it('the planned pages carry the back layout on page 2 of each copy', () => {
    const front = layoutOf(undefined, { name: 'Lê An' });
    const back = layoutOf(undefined, { name: 'Hà Bình' });
    const pages = planPages([{ layout: front, back, copies: 2 }], 'duplex', none);
    expect(pages.map((p) => p.layouts[0])).toEqual([front, back, front, back]);
    // without a back of its own both sides are the front
    expect(planPages([{ layout: front, copies: 1 }], 'duplex', none).map((p) => p.layouts[0])).toEqual([front, front]);
  });
});

describe('suggestions', () => {
  it('remembers typed posts: newest first, no duplicates (any case), not the built-in ones, capped', () => {
    let l: string[] = [];
    l = addRecent(l, '  Trưởng   đoàn ');
    l = addRecent(l, 'Phó đoàn');
    l = addRecent(l, 'TRƯỞNG ĐOÀN');
    expect(l).toEqual(['TRƯỞNG ĐOÀN', 'Phó đoàn']);
    expect(addRecent(l, 'chỉ huy trưởng')).toEqual(l); // built in
    expect(addRecent(l, '   ')).toEqual(l);
    for (let i = 0; i < 60; i++) l = addRecent(l, `Chức vụ ${i}`);
    expect(l).toHaveLength(MAX_RECENT);
    expect(l[0]).toBe('Chức vụ 59');
  });
  it('offers the typed posts first, then the built-in ones', () => {
    const s = roleSuggestions(['Trưởng đoàn']);
    expect(s[0]).toBe('Trưởng đoàn');
    expect(s.slice(1)).toEqual(DEFAULT_ROLES);
  });
});

describe('reordering the list', () => {
  const person = (id: string, row: number) => ({ id, row, rank: '', name: id, role: '', copies: 1 });
  const ids = () => useStore.getState().people.map((p) => p.id);
  it('moveItem takes an item out and puts it at the new index', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('drag and drop, nudging with the keyboard, and back to the order of the file', () => {
    useStore.setState({ people: [person('a', 1), person('b', 2), person('c', 3), person('d', 4)] });
    const s = useStore.getState();
    s.movePerson('d', 'a');
    expect(ids()).toEqual(['d', 'a', 'b', 'c']);
    s.nudgePerson('d', 1);
    expect(ids()).toEqual(['a', 'd', 'b', 'c']);
    s.nudgePerson('a', -1); // already first: nothing happens
    s.nudgePerson('c', 1); // already last
    expect(ids()).toEqual(['a', 'd', 'b', 'c']);
    s.movePerson('zzz', 'a'); // unknown id: nothing happens
    expect(ids()).toEqual(['a', 'd', 'b', 'c']);
    s.resetOrder();
    expect(ids()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('several plates on one sheet', () => {
  it('fits as many plates as possible, the better way up, centred inside the margins', () => {
    const g = nupGrid(90, 54, 'A4', none);
    expect([g.paper.short, g.cols, g.rows, g.perPage]).toEqual(['A4 dọc', 2, 5, 10]);
    const sheet = nupSheet(90, 54, g, 10, none);
    expect(sheet.cells).toHaveLength(10);
    for (const c of sheet.cells) {
      expect(c.x).toBeGreaterThanOrEqual(5);
      expect(c.y).toBeGreaterThanOrEqual(5);
      expect(c.x + c.w).toBeLessThanOrEqual(g.paper.w - 5);
      expect(c.y + c.h).toBeLessThanOrEqual(g.paper.h - 5);
    }
    // left and right (and top and bottom) margins are equal
    const xs = sheet.cells.map((c) => c.x);
    expect(Math.min(...xs) + (Math.max(...xs) + 90)).toBeCloseTo(g.paper.w, 9);
    // two plates never touch: at least the gap between them
    for (const a of sheet.cells) for (const b of sheet.cells) if (a !== b && Math.abs(a.y - b.y) < 1) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(90 + g.gap - 1e-9);
  });
  it('marks and bleed: one set per plate, short marks that stay inside the gap, more room needed', () => {
    const o: SheetOptions = { ...none, crop: true, bleed: true };
    const g = nupGrid(90, 54, 'A4', o);
    expect(g.gap).toBe(8);
    expect(g.perPage).toBeLessThan(nupGrid(90, 54, 'A4', none).perPage + 1);
    const sheet = nupSheet(90, 54, g, 3, o);
    expect(sheet.bleeds).toHaveLength(3);
    expect(sheet.cropMarks).toHaveLength(3 * 8);
    // a mark of one plate never reaches the next plate
    const first = sheet.cells[0];
    for (const m of sheet.cropMarks.slice(0, 8)) {
      for (const [x, y] of [[m.x1, m.y1], [m.x2, m.y2]]) {
        const inside = x > first.x && x < first.x + first.w && y > first.y && y < first.y + first.h;
        expect(inside).toBe(false);
      }
    }
    // an unused cell gets no bleed and no marks (last, partly filled sheet)
    expect(nupSheet(90, 54, g, 0, o).cropMarks).toHaveLength(0);
  });
  it('a plate too big for the sheet gives 1 per page; A3 holds more than A4', () => {
    expect(nupGrid(240, 125, 'A4', none).perPage).toBe(1);
    const a3 = nupGrid(240, 125, 'A3', none);
    expect([a3.paper.short, a3.perPage]).toEqual(['A3 dọc', 3]);
    expect(nupOf('single', { ...none, nup: true, nupPaper: 'A4' }, 240, 125)).toBeNull(); // one per sheet is not "several"
    expect(nupOf('single', { ...none, nup: true, nupPaper: 'A3' }, 240, 125)?.perPage).toBe(3);
  });
  it('applies only when switched on and for 1 mặt or gập đôi', () => {
    const on = { ...none, nup: true, nupPaper: 'A4' as const };
    expect(nupOf('single', on, 90, 54)?.perPage).toBe(10);
    expect(nupOf('fold', on, 90, 54)?.perPage).toBe(4);
    expect(nupOf('single', { ...on, nup: false }, 90, 54)).toBeNull();
    for (const m of ['duplex', 'double'] as const) expect(nupOf(m, on, 90, 54)).toBeNull();
  });
  it('gập đôi: each plate is a folded card (plate x 2), top half turned, one bleed and one set of marks per card', () => {
    const g = nupGrid(90, 54, 'A4', none, 'fold');
    expect([g.paper.short, g.cols, g.rows, g.perPage, g.fold]).toEqual(['A4 dọc', 2, 2, 4, true]);
    const o: SheetOptions = { foldLine: true, crop: true, bleed: true };
    const go = nupGrid(90, 54, 'A4', o, 'fold');
    const sheet = nupSheet(90, 54, go, 3, o);
    expect(sheet.cells).toHaveLength(6);
    expect(sheet.cells.map((c) => c.rotate)).toEqual([true, false, true, false, true, false]);
    // the two halves of a card touch at the fold
    expect(sheet.cells[1].y).toBe(sheet.cells[0].y + 54);
    expect(sheet.cells[1].x).toBe(sheet.cells[0].x);
    expect(sheet.bleeds.map((b) => [b.cell, b.h])).toEqual([[0, 114], [2, 114], [4, 114]]);
    expect(sheet.cropMarks).toHaveLength(3 * 8);
    expect(sheet.foldLines).toHaveLength(3);
    expect(sheet.foldLines[0].y1).toBe(sheet.cells[1].y);
    // ticks in the outer margin only: one pair per row of cards, never over a plate, never off the paper
    expect(sheet.foldTicks).toHaveLength(2 * 2);
    for (const t of sheet.foldTicks) {
      for (const x of [t.x1, t.x2]) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(go.paper.w);
        for (const c of sheet.cells) expect(x > c.x && x < c.x + c.w && t.y1 > c.y && t.y1 < c.y + c.h).toBe(false);
      }
    }
    // cards stay inside the paper with the margin, and never overlap
    for (const c of sheet.cells) {
      expect(c.x).toBeGreaterThanOrEqual(5);
      expect(c.y + c.h).toBeLessThanOrEqual(go.paper.h - 5);
    }
  });
  it('gập đôi 15 x 9 cm: A4 holds only one card (15 x 18 cm), A3 holds two', () => {
    const on = { ...none, crop: true, nup: true };
    expect(nupGrid(150, 90, 'A4', on, 'fold').perPage).toBe(1);
    expect(nupOf('fold', { ...on, nupPaper: 'A4' }, 150, 90)).toBeNull();
    const a3 = nupOf('fold', { ...on, nupPaper: 'A3' }, 150, 90)!;
    expect([a3.paper.short, a3.cols, a3.rows]).toEqual(['A3 ngang', 2, 1]);
  });
  it('gập đôi: planned pages show each plate in both halves of its card', () => {
    const a = layoutOf(undefined, { name: 'A' });
    const b = layoutOf(undefined, { name: 'B' });
    const g = nupGrid(90, 54, 'A4', none, 'fold');
    const pages = planPages([{ layout: a, copies: 2 }, { layout: b, copies: 3 }], 'fold', none, g);
    expect(pages).toHaveLength(2);
    expect(pages[0].layouts).toEqual([a, a, a, a, b, b, b, b]);
    expect(pages[1].layouts).toEqual([b, b]);
    expect(pages[1].sheet.cells).toHaveLength(2);
    expect(pageCount(5, 'fold', g)).toBe(2);
    // a grid made for another mode is ignored
    expect(pageCount(5, 'single', g)).toBe(5);
    expect(pageCount(5, 'fold', nupGrid(90, 54, 'A4', none))).toBe(5);
  });
  it('plates of all copies fill the sheets in list order; the last sheet is partly filled', () => {
    const a = layoutOf(undefined, { name: 'A' });
    const b = layoutOf(undefined, { name: 'B' });
    const g = nupGrid(90, 54, 'A4', none);
    const pages = planPages([{ layout: a, copies: 3 }, { layout: b, copies: 4 }], 'single', none, g);
    expect(pages).toHaveLength(1);
    expect(pages[0].layouts).toEqual([a, a, a, b, b, b, b]);
    expect(pages[0].sheet.cells).toHaveLength(7);
    const many = planPages([{ layout: a, copies: 25 }], 'single', none, g);
    expect(many.map((p) => p.layouts.length)).toEqual([10, 10, 5]);
    expect(many.map((p) => p.sheet.cells.length)).toEqual([10, 10, 5]);
    expect(pageCount(25, 'single', g)).toBe(3);
    expect(totalPages([{ copies: 20 }, { copies: 5 }], 'single', g)).toBe(3);
    // not for the other modes: a grid is ignored there
    expect(planPages([{ layout: a, copies: 3 }], 'duplex', none, g)).toHaveLength(6);
    expect(pageCount(3, 'duplex', g)).toBe(6);
    expect(totalPages([{ copies: 3 }], 'single')).toBe(3);
  });
});
