import { useEffect } from 'react';
import { planPages, type Seg, type Sheet } from '../lib/sheet';
import type { PlateLayout } from '../lib/layout';
import { useStore } from '../store';
import { PlateGroup } from './PlatePreview';

/** Marks are black hairlines (0.5 pt) like the ones in the PDF. */
const HAIR = 0.5 * (25.4 / 72);

function Line({ s, color, width, dash }: { s: Seg; color: string; width: number; dash?: string }) {
  return <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={color} strokeWidth={width} strokeDasharray={dash} />;
}

/**
 * One printed page, drawn from the same Sheet geometry the PDF uses. The SVG fills its page box (100% x 100%) and its
 * viewBox is the paper in mm, so the plate is true size whatever the dialog's "Tỷ lệ" says.
 */
function PageSvg({ layouts, sheet }: { layouts: PlateLayout[]; sheet: Sheet }) {
  const layoutAt = (i: number) => layouts[Math.min(i, layouts.length - 1)];
  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${sheet.pageW} ${sheet.pageH}`} className="block">
      {sheet.bleeds.map((b, i) => (
        <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill={layoutAt(b.cell).bg} />
      ))}
      {sheet.cells.map((c, i) => (
        <PlateGroup key={i} layout={layoutAt(i)} x={c.x} y={c.y} rotate={c.rotate} hints={false} />
      ))}
      {sheet.foldLines.map((f, i) => (
        <Line key={i} s={f} color="#fff" width={0.5} dash="3 2" />
      ))}
      {sheet.foldTicks.map((t, i) => (
        <Line key={i} s={t} color="#000" width={HAIR} />
      ))}
      {sheet.cropMarks.map((m, i) => (
        <Line key={i} s={m} color="#000" width={HAIR} />
      ))}
    </svg>
  );
}

/**
 * Hidden on screen; while a print job is set it is the only thing the browser prints.
 * `@page` carries the paper size and a 0 margin, so the page is the sheet. Each `.print-page` is exactly one page box
 * (100vw x 100vh in print, see index.css), never a size in mm: with a custom scale in the dialog (say 107%) a page
 * sized in mm spilled onto a second, nearly blank page, so "2 mặt" put each front's spill on its back and every sheet
 * came out printed on one side only.
 */
export function PrintRoot() {
  const job = useStore((s) => s.printJob);
  const clear = useStore((s) => s.setPrintJob);

  useEffect(() => {
    if (!job) return;
    let alive = true;
    document.body.classList.add('printing');
    const done = () => {
      document.body.classList.remove('printing');
      if (alive) clear(null);
    };
    window.addEventListener('afterprint', done, { once: true });
    // wait for fonts and one paint, so the dialog opens on the finished sheet
    document.fonts.ready.then(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!alive) return;
          try {
            window.print();
          } catch {
            done();
          }
        }),
      ),
    );
    return () => {
      alive = false;
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing');
    };
  }, [job, clear]);

  if (!job || !job.items.length) return null;
  // the very pages of the PDF, in the same order (front and back for "2 mặt", several plates per sheet when asked)
  const pages = planPages(job.items, job.mode, job.options, job.nup);
  const first = pages[0].sheet;
  return (
    <div className="print-root" aria-hidden="true">
      <style>{`@page { size: ${first.pageW}mm ${first.pageH}mm; margin: 0 }`}</style>
      {pages.map((pg, p) => (
        <div key={p} className="print-page">
          <PageSvg layouts={pg.layouts} sheet={pg.sheet} />
        </div>
      ))}
    </div>
  );
}
