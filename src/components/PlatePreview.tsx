import type { PlateLayout } from '../lib/layout';
import type { PrintMode } from '../lib/types';

/**
 * SVG preview of a plate (or a folded sheet) drawn from the mm-based PlateLayout.
 * viewBox units are millimetres, so what you see is to scale.
 */
export function PlateSvg({ layout, mode = 'single', pxPerMm }: { layout: PlateLayout; mode?: PrintMode; pxPerMm: number }) {
  const { w, h } = layout;
  const fold = mode === 'fold';
  const totalH = fold ? 2 * h : h;

  const plate = (rotate: boolean, y: number, key: string) => {
    const half = layout.border / 2;
    return (
      <g key={key} transform={rotate ? `rotate(180 ${w / 2} ${y + h / 2})` : undefined}>
        <rect x={0} y={y} width={w} height={h} fill={layout.bg} />
        <rect
          x={layout.inset + half}
          y={y + layout.inset + half}
          width={w - 2 * layout.inset - layout.border}
          height={h - 2 * layout.inset - layout.border}
          fill="none"
          stroke={layout.frameColor}
          strokeWidth={layout.border}
        />
        {layout.lines.map((l, i) => (
          <text
            key={i}
            x={w / 2}
            y={y + l.cy}
            textAnchor="middle"
            dominantBaseline="central"
            fill={layout.textColor}
            opacity={l.placeholder ? 0.35 : undefined}
            fontFamily={layout.font.family}
            fontWeight={layout.font.weight}
            fontSize={l.fontSize}
          >
            {l.text}
          </text>
        ))}
      </g>
    );
  };

  return (
    <svg
      role="img"
      aria-label="Xem trước biển chức danh"
      width={w * pxPerMm}
      height={totalH * pxPerMm}
      viewBox={`0 0 ${w} ${totalH}`}
      className="block"
    >
      {fold ? [plate(true, 0, 't'), plate(false, h, 'b')] : plate(false, 0, 'b')}
      {fold && <line x1={0} x2={w} y1={h} y2={h} stroke="#fff" strokeWidth={0.5} strokeDasharray="3 2" opacity={0.95} />}
    </svg>
  );
}
