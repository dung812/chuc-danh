import { useEffect } from 'react';
import { copySheets, type Seg, type Sheet } from '../lib/sheet';
import { useStore, type PrintJob } from '../store';
import { PlateGroup } from './PlatePreview';

/** Marks are black hairlines (0.5 pt) like the ones in the PDF. */
const HAIR = 0.5 * (25.4 / 72);

function Line({ s, color, width, dash }: { s: Seg; color: string; width: number; dash?: string }) {
  return <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={color} strokeWidth={width} strokeDasharray={dash} />;
}

/** One printed page, drawn from the same Sheet geometry the PDF uses. SVG sized in mm, so 100% print scale is true size. */
function PageSvg({ job, index, sheet }: { job: PrintJob; index: number; sheet: Sheet }) {
  const { layout } = job.items[index];
  return (
    <svg width={`${sheet.pageW}mm`} height={`${sheet.pageH}mm`} viewBox={`0 0 ${sheet.pageW} ${sheet.pageH}`} className="block">
      {sheet.bleed && <rect x={sheet.bleed.x} y={sheet.bleed.y} width={sheet.bleed.w} height={sheet.bleed.h} fill={layout.bg} />}
      {sheet.cells.map((c, i) => (
        <PlateGroup key={i} layout={layout} x={c.x} y={c.y} rotate={c.rotate} hints={false} />
      ))}
      {sheet.foldLine && <Line s={sheet.foldLine} color="#fff" width={0.5} dash="3 2" />}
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
 * `@page` carries the paper size and a 0 margin, so the page is the sheet and nothing is rescaled.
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
  // same pages, in the same order, as the PDF (front and back for "2 mặt")
  const pages: { item: number; sheet: Sheet }[] = [];
  job.items.forEach((it, i) => {
    const sheets = copySheets(it.layout.w, it.layout.h, job.mode, job.options);
    for (let c = 0; c < it.copies; c++) for (const sheet of sheets) pages.push({ item: i, sheet });
  });
  const first = pages[0].sheet;
  return (
    <div className="print-root" aria-hidden="true">
      <style>{`@page { size: ${first.pageW}mm ${first.pageH}mm; margin: 0 }`}</style>
      {pages.map((pg, p) => (
        <div key={p} className="print-page" style={{ width: `${first.pageW}mm`, height: `${first.pageH}mm` }}>
          <PageSvg job={job} index={pg.item} sheet={pg.sheet} />
        </div>
      ))}
    </div>
  );
}
