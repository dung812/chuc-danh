import type { PlateLayout } from '../lib/layout';
import type { PrintMode } from '../lib/types';

/**
 * One plate drawn from the mm-based PlateLayout, at (x, y) in the parent's mm coordinate system.
 * `hints` draws the faded hint text of empty fields: on for the screen preview, off for print.
 * Kerning on, ligatures off: the PDF exporter places single glyphs the same way.
 */
export function PlateGroup({ layout, x = 0, y = 0, rotate = false, hints = true }: { layout: PlateLayout; x?: number; y?: number; rotate?: boolean; hints?: boolean }) {
  const { w, h } = layout;
  const half = layout.border / 2;
  return (
    <g transform={rotate ? `rotate(180 ${x + w / 2} ${y + h / 2})` : undefined}>
      <rect x={x} y={y} width={w} height={h} fill={layout.bg} />
      <rect
        x={x + layout.inset + half}
        y={y + layout.inset + half}
        width={w - 2 * layout.inset - layout.border}
        height={h - 2 * layout.inset - layout.border}
        fill="none"
        stroke={layout.frameColor}
        strokeWidth={layout.border}
      />
      {layout.lines.map((l, i) =>
        l.placeholder && !hints ? null : (
          <text
            key={i}
            x={x + w / 2}
            y={y + l.baseline}
            textAnchor="middle"
            fill={layout.textColor}
            opacity={l.placeholder ? 0.35 : undefined}
            fontFamily={layout.font.family}
            fontWeight={layout.font.weight}
            fontSize={l.fontSize}
            style={{ fontKerning: 'normal', fontVariantLigatures: 'none' }}
          >
            {l.text}
          </text>
        ),
      )}
    </g>
  );
}

/**
 * SVG preview of a plate (or a folded sheet) drawn from the mm-based PlateLayout.
 * viewBox units are millimetres, so what you see is to scale.
 */
export function PlateSvg({ layout, mode = 'single', pxPerMm }: { layout: PlateLayout; mode?: PrintMode; pxPerMm: number }) {
  const { w, h } = layout;
  const fold = mode === 'fold';
  const totalH = fold ? 2 * h : h;

  return (
    <svg role="img" aria-label="Xem trước biển chức danh" width={w * pxPerMm} height={totalH * pxPerMm} viewBox={`0 0 ${w} ${totalH}`} className="block">
      {fold ? (
        <>
          <PlateGroup layout={layout} rotate />
          <PlateGroup layout={layout} y={h} />
        </>
      ) : (
        <PlateGroup layout={layout} />
      )}
      {fold && <line x1={0} x2={w} y1={h} y2={h} stroke="#fff" strokeWidth={0.5} strokeDasharray="3 2" opacity={0.95} />}
    </svg>
  );
}
