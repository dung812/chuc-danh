import { useMemo } from 'react';
import { PlateSvg } from '../components/PlatePreview';
import { Check, choiceClass, cx, LockIcon, Pill, SectionTitle, Segmented, StubButton, TextField } from '../components/ui';
import { FONT_GROUPS, FONTS } from '../lib/fonts';
import { useLayout } from '../lib/measure';
import { BRONZE_BG_SWATCHES, BRONZE_TEXT_SWATCHES, PALETTES } from '../lib/palettes';
import { choosePaper, cmText, PRESETS, plateSizeMm } from '../lib/size';
import type { PlateStyle, PrintMode } from '../lib/types';
import { useStore } from '../store';

export function EditorScreen() {
  return (
    <div className="flex flex-1 flex-wrap items-stretch">
      <ControlPanel />
      <PreviewPane />
    </div>
  );
}

/* ───────────────────────── left panel ───────────────────────── */

function ControlPanel() {
  return (
    <aside className="no-print box-border flex flex-none basis-[400px] flex-col gap-[22px] border-r border-line bg-white px-6 py-5">
      <TypeSection />
      <ContentSection />
      <FontSection />
      <SizeSection />
      <ColorSection />
    </aside>
  );
}

function TypeSection() {
  const type = useStore((s) => s.style.type);
  const patch = useStore((s) => s.patchStyle);
  const btn = (id: PlateStyle['type'], title: string, desc: string) => (
    <button
      type="button"
      aria-pressed={type === id}
      onClick={() => patch({ type: id })}
      className={cx('flex flex-col gap-0.5 rounded-[10px] px-3.5 py-2.5', choiceClass(type === id))}
    >
      <span className="text-[14px] font-bold">{title}</span>
      <span className="text-[12px] font-normal text-ink3">{desc}</span>
    </button>
  );
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>Loại biển</SectionTitle>
      <div role="group" aria-label="Loại biển" className="flex flex-col gap-2">
        {btn('mica', 'Mica để bàn', 'Mẫu tiêu chuẩn, in giấy hoặc decal. Bảng màu cố định.')}
        {btn('bronze', 'Đồng đế gỗ', 'Chỉ huy, lãnh đạo cấp cao. Chỉnh màu tự do, xuất file gửi xưởng.')}
      </div>
    </section>
  );
}

function ContentSection() {
  const style = useStore((s) => s.style);
  const content = useStore((s) => s.content);
  const patchStyle = useStore((s) => s.patchStyle);
  const patch = useStore((s) => s.patchContent);
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>1 · Nội dung</SectionTitle>
      <Segmented
        label="Số dòng chữ"
        value={style.lines}
        onChange={(lines) => patchStyle({ lines })}
        options={[
          { value: 3, label: '3 dòng' },
          { value: 1, label: '1 dòng' },
        ]}
      />
      {style.lines === 3 ? (
        <div className="flex flex-col gap-3">
          <TextField id="rank" label="Cấp bậc" value={content.rank} onChange={(rank) => patch({ rank })} />
          <TextField id="name" label="Họ và tên" value={content.name} onChange={(name) => patch({ name })} />
          <TextField id="role" label="Chức vụ" value={content.role} onChange={(role) => patch({ role })} />
        </div>
      ) : (
        <TextField id="single" label="Nội dung (1 dòng)" value={content.single} onChange={(single) => patch({ single })} />
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <Check checked={style.upper} onChange={() => patchStyle({ upper: !style.upper })}>
          Tự động IN HOA
        </Check>
        <Check checked={style.autofit} onChange={() => patchStyle({ autofit: !style.autofit })}>
          Tự co chữ vừa khung
        </Check>
      </div>
    </section>
  );
}

function FontSection() {
  const fontId = useStore((s) => s.style.fontId);
  const patch = useStore((s) => s.patchStyle);
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>2 · Font chữ</SectionTitle>
      <div className="flex max-h-[312px] flex-col gap-1.5 overflow-y-auto rounded-[10px] border border-line bg-surface2 p-1.5">
        {FONT_GROUPS.map((g) => (
          <div key={g} className="flex flex-col gap-1.5">
            <div className="px-1.5 pb-0.5 pt-2 text-[11px] font-bold uppercase tracking-[.05em] text-muted">{g}</div>
            {FONTS.filter((f) => f.group === g).map((f) => {
              const on = f.id === fontId;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => patch({ fontId: f.id })}
                  className={cx('box-border flex h-[46px] w-full items-center justify-between gap-3 rounded-[10px] px-3', choiceClass(on))}
                >
                  <span className="whitespace-nowrap text-[17px] leading-tight text-ink" style={{ fontFamily: f.family, fontWeight: f.weight }}>
                    TRẦN VĂN ÂN
                  </span>
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-ink3">
                    {f.label}
                    {f.isDefault && <span className="rounded-full bg-yellow px-1.5 py-px text-[10px] font-bold text-ink">Mặc định</span>}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <StubButton phase={2} className="flex-[1_1_auto]">
          + Tải font (.ttf, .otf)
        </StubButton>
        <StubButton phase={2} className="flex-[1_1_auto]">
          + Dùng font cài trên máy
        </StubButton>
      </div>
      <p className="m-0 text-[12px] leading-normal text-muted">
        Danh sách hiển thị bằng font tương đương miễn phí. Muốn ra đúng Times New Roman, Arial, Trajan... hãy dùng font cài trên máy hoặc tải font. App cảnh báo nếu font thiếu dấu tiếng Việt.
      </p>
    </section>
  );
}

function SizeSection() {
  const style = useStore((s) => s.style);
  const patch = useStore((s) => s.patchStyle);
  const setCustom = useStore((s) => s.setCustomSize);
  const size = useMemo(() => plateSizeMm(style), [style]);
  const custom = style.presetId === 'custom';
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>3 · Kích thước đơn vị</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => {
          const on = style.presetId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => patch({ presetId: p.id })}
              className={cx(
                'h-9 flex-[1_1_calc(50%-4px)] whitespace-nowrap rounded-lg px-2 text-[13px] font-medium',
                on ? 'border-[1.5px] border-brand bg-brand-tint text-brand-dark' : 'border border-field bg-white text-ink',
              )}
            >
              {p.label}
            </button>
          );
        })}
        <StubButton phase={2} className="flex-[1_1_calc(50%-4px)]">
          + Lưu kích thước này
        </StubButton>
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <TextField id="wcm" label="Rộng (cm)" inputMode="decimal" value={custom ? style.customW : cmText(size.w)} onChange={(v) => setCustom('w', v)} />
        </div>
        <span aria-hidden="true" className="pb-2.5 text-muted">
          ×
        </span>
        <div className="flex-1">
          <TextField id="hcm" label="Cao (cm)" inputMode="decimal" value={custom ? style.customH : cmText(size.h)} onChange={(v) => setCustom('h', v)} />
        </div>
      </div>
      <p className="m-0 text-[12px] leading-normal text-muted">
        * Kích thước nhỏ 15 × 9 cm là ước lượng. Sửa hai ô số cho đúng chuẩn đơn vị rồi bấm "Lưu kích thước này". Danh sách lưu trên máy này.
      </p>
    </section>
  );
}

function ColorSection() {
  const style = useStore((s) => s.style);
  const patch = useStore((s) => s.patchStyle);
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>4 · Màu sắc</SectionTitle>
      {style.type === 'mica' ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2 rounded-lg bg-page px-3 py-2 text-[12px] text-ink3">
            <LockIcon size={14} stroke="#4A463F" />
            Bảng màu chuẩn, không chỉnh tự do. Viền lấy theo màu chữ.
          </div>
          {PALETTES.map((p) => {
            const on = style.paletteId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => patch({ paletteId: p.id })}
                className={cx('flex items-center gap-3 rounded-[10px] px-3 py-2.5', choiceClass(on))}
              >
                <span className="relative box-border h-10 w-16 flex-none" style={{ background: p.bg }}>
                  <span
                    className="absolute inset-1 box-border flex items-center justify-center text-[12px]"
                    style={{ border: `1.5px solid ${p.fg}`, color: p.fg, fontFamily: 'Anton, Impact, sans-serif' }}
                  >
                    ĐẠI TÁ
                  </span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[13px] font-bold">{p.title}</span>
                  <span className="text-[12px] font-normal text-ink3">{p.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <SwatchRow title="Màu chữ" value={style.textColor} list={BRONZE_TEXT_SWATCHES} onPick={(textColor) => patch({ textColor })} />
          {!style.frameLinked && <SwatchRow title="Màu khung" value={style.frameColor} list={BRONZE_TEXT_SWATCHES} onPick={(frameColor) => patch({ frameColor })} />}
          <SwatchRow title="Màu nền" value={style.bgColor} list={BRONZE_BG_SWATCHES} onPick={(bgColor) => patch({ bgColor })} />
          <Check checked={style.frameLinked} onChange={() => patch({ frameLinked: !style.frameLinked })}>
            Khung cùng màu chữ
          </Check>
        </div>
      )}
    </section>
  );
}

function SwatchRow({ title, value, list, onPick }: { title: string; value: string; list: [string, string][]; onPick: (hex: string) => void }) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : '#ffffff';
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium text-ink2">{title}</span>
      <div className="flex flex-wrap items-center gap-2.5">
        {list.map(([c, label]) => {
          const on = value.toLowerCase() === c.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              aria-label={label}
              aria-pressed={on}
              onClick={() => onPick(c)}
              className="size-[30px] flex-none rounded-full border border-field p-0"
              style={{ background: c, boxShadow: on ? '0 0 0 2px #fff, 0 0 0 4px #1F1D1A' : undefined }}
            />
          );
        })}
        <label className="flex items-center gap-2">
          <input
            type="color"
            value={safe}
            onChange={(e) => onPick(e.target.value)}
            aria-label="Chọn màu khác"
            className="size-[30px] cursor-pointer rounded-full border border-field bg-transparent p-0"
          />
          <span className="text-[12px] text-muted">{value.toUpperCase()}</span>
        </label>
      </div>
    </div>
  );
}

/* ───────────────────────── right: preview ───────────────────────── */

const MODES: { value: PrintMode; label: string }[] = [
  { value: 'single', label: '1 mặt' },
  { value: 'fold', label: 'Gập đôi' },
  { value: 'double', label: '2 trang (dán)' },
];

function PreviewPane() {
  const style = useStore((s) => s.style);
  const content = useStore((s) => s.content);
  const patch = useStore((s) => s.patchStyle);
  const tip = useStore((s) => s.tip);
  const toggleTip = useStore((s) => s.toggleTip);
  const go = useStore((s) => s.go);

  const mica = style.type === 'mica';
  const mode: PrintMode = mica ? style.mode : 'single';
  const fold = mode === 'fold';
  const layout = useLayout(style, content);
  const paper = choosePaper(layout.w, layout.h, mode);

  const totalH = fold ? 2 * layout.h : layout.h;
  const pxPerMm = Math.min(760 / layout.w, (fold ? 540 : 500) / totalH);

  let hint: string;
  if (!mica) hint = 'Màu hiển thị là mô phỏng. Màu thật do xưởng sơn và ăn mòn. Xuất SVG hoặc PDF vector để gửi xưởng.';
  else if (mode === 'fold') hint = paper.needsA3 ? 'Cần giấy A3. Máy in chỉ có A4: dùng "2 trang (dán)".' : '1 tờ giấy, ô trên xoay 180°. Gập ở đường giữa rồi dựng lên.';
  else if (mode === 'double') hint = 'Xuất 2 trang giống nhau. In rồi dán lưng vào nhau.';
  else hint = 'Mỗi bảng 1 ô. Cắt rồi lồng vào đế mica.';

  const modeName = mode === 'fold' ? 'Gập đôi' : mode === 'double' ? '2 trang (dán)' : '1 mặt';
  const footer = mica ? `${modeName} · ${paper.label}. Xem trước đúng tỉ lệ.` : `Biển đồng · ${paper.label}. Xem trước đúng tỉ lệ.`;

  return (
    <main className="flex min-w-0 flex-[999_1_560px] flex-col">
      <div className="no-print flex flex-wrap items-center gap-4 border-b border-line bg-white px-6 py-3">
        {mica ? (
          <Segmented label="Chế độ in" value={mode} onChange={(m) => patch({ mode: m })} options={MODES} className="w-[360px] max-w-full" />
        ) : (
          <span className="rounded-full bg-seg px-2.5 py-1 text-[12px] font-bold">Biển đồng · xuất file gửi xưởng</span>
        )}
        <span className="min-w-[320px] flex-1 text-[13px] text-ink3">{hint}</span>
      </div>

      <div className="flex min-h-[640px] flex-1 flex-col items-center justify-center gap-4 bg-stage p-6">
        <div className="relative bg-white shadow-[0_1px_2px_rgba(0,0,0,.12),0_8px_24px_rgba(0,0,0,.10)]">
          <PlateSvg layout={layout} mode={mode} pxPerMm={pxPerMm} />
          {fold && (
            <>
              <span
                className="absolute left-2 z-[2] rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-ink"
                style={{ top: layout.h * pxPerMm - 11 }}
              >
                Đường gập
              </span>
              <span className="absolute right-2 top-2 z-[2] rounded-full bg-white/95 px-2 py-[3px] text-[11px] font-semibold text-ink">Ô trên: xoay 180°</span>
            </>
          )}
        </div>
        <div className="text-center text-[13px] text-ink2">
          Mỗi bảng {cmText(layout.w)} × {cmText(layout.h)} cm · giấy cần dùng: {paper.label}
        </div>
        <div className="flex flex-wrap justify-center gap-2" aria-live="polite">
          {layout.notes.map((n) => (
            <Pill key={n.text} level={n.level}>
              {n.text}
            </Pill>
          ))}
        </div>
        {!layout.font.vietnameseOk && (
          <Pill level="err">Font {layout.font.short} thiếu dấu tiếng Việt, chọn font khác</Pill>
        )}
      </div>

      {tip && (
        <div className="no-print border-t border-[#f0dc9b] bg-[#fff8e1] px-6 py-3 text-[13px] leading-normal text-ink2">
          Sẽ mở hộp thoại in của trình duyệt: khổ giấy {paper.label} đã đặt sẵn, lề 0, tỉ lệ 100%. Bạn chọn máy in và bật In màu.
        </div>
      )}
      <div className="no-print flex flex-wrap items-center gap-3 border-t border-line bg-white px-6 py-3.5">
        <span className="min-w-[240px] flex-1 text-[13px] text-ink3">{footer}</span>
        <button type="button" onClick={() => go('import')} className="inline-flex h-10 items-center rounded-lg border border-field bg-white px-4 text-[14px] font-semibold">
          Nhập nhiều người từ Excel
        </button>
        <button
          type="button"
          aria-pressed={tip}
          onClick={toggleTip}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-field bg-white px-4 text-[14px] font-semibold"
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1F1D1A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9V3h12v6" />
            <rect x="3" y="9" width="18" height="9" rx="2" />
            <path d="M7 14h10v7H7z" />
          </svg>
          In ngay
        </button>
        <button type="button" onClick={() => go('export')} className="inline-flex h-10 items-center rounded-lg border-0 bg-brand px-5 text-[14px] font-semibold text-white">
          Xuất file
        </button>
      </div>
    </main>
  );
}

