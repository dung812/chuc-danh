import { useMemo } from 'react';
import { PlateSvg } from '../components/PlatePreview';
import { Check, Pill, SectionTitle } from '../components/ui';
import { getFont } from '../lib/fonts';
import { computeLayout, missingField } from '../lib/layout';
import { canvasMeasurer, useFontsReady, useLayout } from '../lib/measure';
import { getPalette } from '../lib/palettes';
import { cmText, PRESETS, plateSizeMm } from '../lib/size';
import { effectiveMode } from '../lib/export';
import { sheetPaper } from '../lib/sheet';
import type { NoteLevel, Person, PlateStyle } from '../lib/types';
import { useStore } from '../store';

interface Status {
  level: NoteLevel;
  label: string;
}

const SHRINK_FLAG = 0.75;

function personStatus(style: PlateStyle, p: Person): Status {
  const content = { rank: p.rank, name: p.name, role: p.role, single: p.name };
  const miss = missingField(style, content);
  if (miss) return { level: 'err', label: `Thiếu ${miss}` };
  const notes = computeLayout(style, content, canvasMeasurer).notes;
  const glyph = notes.find((n) => n.kind === 'glyph');
  if (glyph) return { level: 'err', label: 'Font thiếu chữ' };
  if (notes.some((n) => n.level === 'err')) return { level: 'err', label: 'Chữ tràn khung' };
  // a few percent of shrinking is normal; only flag rows that shrink a lot or wrap
  const strong = notes.find((n) => n.kind === 'wrap' || (n.kind === 'shrink' && (n.ratio ?? 1) < SHRINK_FLAG));
  if (strong) {
    const f = strong.field;
    return { level: 'warn', label: `${f === 'role' ? 'Chức vụ' : f === 'rank' ? 'Cấp bậc' : 'Tên'} dài, tự co chữ` };
  }
  return { level: 'ok', label: 'Sẵn sàng' };
}

export function ImportScreen() {
  const style = useStore((s) => s.style);
  const people = useStore((s) => s.people);
  const selectedIds = useStore((s) => s.selectedIds);
  const previewId = useStore((s) => s.previewId);
  const toggle = useStore((s) => s.toggleSelected);
  const setPreview = useStore((s) => s.setPreview);
  const go = useStore((s) => s.go);
  const openExport = useStore((s) => s.openExport);
  const notify = useStore((s) => s.notify);

  const { version: fontsV } = useFontsReady(style.fontId, people.flatMap((p) => [p.rank, p.name, p.role]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => people.map((p) => ({ p, st: personStatus(style, p) })), [people, style, fontsV]);
  const count = (l: NoteLevel) => rows.filter((r) => r.st.level === l).length;
  const selected = people.filter((p) => selectedIds.includes(p.id));
  const preview = people.find((p) => p.id === previewId) ?? people[0];
  const previewIndex = people.findIndex((p) => p.id === preview.id) + 1;

  const previewContent = useMemo(() => ({ rank: preview.rank, name: preview.name, role: preview.role, single: preview.name }), [preview]);
  const layout = useLayout(style, previewContent);
  const { w, h } = plateSizeMm(style);
  const mode = effectiveMode(style);
  const exportOptions = useStore((s) => s.export);
  const paper = sheetPaper(w, h, mode, exportOptions);
  const pal = getPalette(style.paletteId);
  const sizeLabel = style.presetId === 'custom' ? `${cmText(w)} × ${cmText(h)} cm` : PRESETS.find((x) => x.id === style.presetId)!.label.replace(' *', '');
  const modeName = mode === 'fold' ? 'Gập đôi' : mode === 'double' ? '2 trang (dán)' : '1 mặt';

  const grid = 'grid grid-cols-[28px_36px_92px_minmax(0,1.4fr)_minmax(0,1.2fr)_176px] items-center gap-2';

  return (
    <div className="flex flex-1 flex-col">
      <div className="no-print flex flex-wrap items-center justify-between gap-6 px-6 pb-1 pt-5">
        <div>
          <h1 className="m-0 text-[24px] font-bold tracking-[-0.02em]">Nhập từ Excel</h1>
          <p className="m-0 mt-1 text-[14px] text-ink3">
            Mỗi dòng trong file là 1 bảng chức danh. Kiểu in (loại biển, bảng màu, font, kích thước) dùng chung cho cả danh sách.
          </p>
        </div>
        <ol className="m-0 flex list-none items-center gap-3 p-0 text-[13px]">
          <Step done>Chọn file</Step>
          <li aria-hidden="true" className="w-7 border-t-2 border-ok-fg" />
          <Step done>Ghép cột</Step>
          <li aria-hidden="true" className="w-7 border-t-2 border-ink" />
          <li aria-current="step" className="flex items-center gap-2 font-bold">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-ink text-[12px] text-white">3</span>
            Kiểm tra &amp; xuất
          </li>
        </ol>
      </div>

      <div className="flex flex-1 flex-wrap items-start gap-5 px-6 pb-6 pt-4">
        {/* file + column mapping (static in Phase 1) */}
        <section aria-label="File và ghép cột" className="box-border flex flex-none basis-[280px] flex-col gap-[18px] rounded-xl border border-line bg-white p-5">
          <div className="flex flex-col gap-2.5">
            <SectionTitle>File đã chọn</SectionTitle>
            <div className="flex items-center gap-3 rounded-lg border border-field bg-surface2 p-3">
              <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1B5E34" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
                <path d="M14 3v6h6M9 13l6 6M15 13l-6 6" />
              </svg>
              <div className="min-w-0">
                <div className="truncate text-[14px] font-semibold">danh-sach-trung-doi.xlsx</div>
                <div className="text-[12px] text-muted">Sheet1 · {people.length} dòng dữ liệu</div>
              </div>
            </div>
            <button type="button" onClick={() => notify('Đọc file Excel thật sẽ làm ở Phase 4. Hiện đang dùng danh sách mẫu.')} className="self-start border-0 bg-transparent p-0 text-[13px] font-semibold text-brand underline">
              Đổi file khác
            </button>
          </div>

          <div className="flex flex-col gap-3">
            <SectionTitle>Ghép cột</SectionTitle>
            <p className="m-0 text-[12px] leading-normal text-muted">App tự nhận cột theo tiêu đề. Chỉ cần sửa nếu nhận sai.</p>
            {[
              ['c1', 'Cấp bậc', 'Cột B · Cấp bậc'],
              ['c2', 'Họ và tên', 'Cột C · Họ và tên'],
              ['c3', 'Chức vụ', 'Cột D · Chức vụ'],
            ].map(([id, label, opt]) => (
              <div key={id} className="flex flex-col gap-1.5">
                <label htmlFor={id} className="text-[13px] font-medium text-ink2">
                  {label}
                </label>
                <select id={id} className="h-10 rounded-lg border border-field bg-white px-2.5 text-[14px]">
                  <option>{opt}</option>
                </select>
              </div>
            ))}
            <Check checked onChange={() => notify('Đổi cách đọc dòng đầu sẽ làm ở Phase 4.')}>
              Dòng đầu là tiêu đề cột
            </Check>
          </div>

          <div className="rounded-lg bg-page p-3 text-[12px] leading-[1.55] text-ink3">
            Chưa có file?{' '}
            <button type="button" onClick={() => notify('File Excel mẫu sẽ có ở Phase 4.')} className="border-0 bg-transparent p-0 font-semibold text-brand underline">
              Tải file Excel mẫu (.xlsx)
            </button>{' '}
            với 3 cột: Cấp bậc, Họ và tên, Chức vụ. Dòng trống tự bỏ qua.
          </div>
        </section>

        {/* list */}
        <section aria-label="Danh sách người" className="box-border min-w-0 flex-[999_1_520px] overflow-hidden rounded-xl border border-line bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
            <h2 className="m-0 text-[16px] font-bold">{people.length} người</h2>
            <Pill level="ok">{count('ok')} sẵn sàng</Pill>
            {count('warn') > 0 && <Pill level="warn">{count('warn')} tên dài</Pill>}
            {count('err') > 0 && <Pill level="err">{count('err')} thiếu thông tin</Pill>}
            <span className="ml-auto text-[13px] text-muted">Bấm vào một dòng để xem trước bên phải</span>
          </div>
          <div className={`${grid} border-b border-line bg-surface2 px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[.04em] text-muted`}>
            <span />
            <span>#</span>
            <span>Cấp bậc</span>
            <span>Họ và tên</span>
            <span>Chức vụ</span>
            <span>Trạng thái</span>
          </div>
          {rows.map(({ p, st }, i) => (
            <div
              key={p.id}
              role="button"
              tabIndex={0}
              aria-pressed={p.id === preview.id}
              aria-label={`Xem trước dòng ${i + 1}: ${p.name}`}
              onClick={() => setPreview(p.id)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setPreview(p.id);
                }
              }}
              className={`${grid} box-border h-11 cursor-pointer border-b border-line2 px-5 ${p.id === preview.id ? 'bg-brand-tint' : ''}`}
            >
              <input
                type="checkbox"
                checked={selectedIds.includes(p.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => toggle(p.id)}
                aria-label={`Chọn dòng ${i + 1}`}
                className="m-0 size-4"
              />
              <span className="text-[13px] text-muted">{i + 1}</span>
              <span className="truncate text-[14px]">{p.rank}</span>
              <span className="truncate text-[14px] font-semibold">{p.name}</span>
              <span className={`truncate text-[14px] ${p.role ? '' : 'italic text-err-fg'}`}>{p.role || 'Để trống'}</span>
              <span className="justify-self-start">
                <Pill level={st.level}>{st.label}</Pill>
              </span>
            </div>
          ))}
          <div className="bg-surface2 px-5 py-3 text-[12px] text-muted">
            Dòng có tên hoặc chức vụ quá dài vẫn được in: app tự co chữ cho vừa khung, nếu quá dài thì xuống 2 dòng. Dòng thiếu thông tin mặc định không chọn.
          </div>
        </section>

        {/* preview + summary */}
        <aside aria-label="Xem trước" className="box-border flex flex-none basis-80 flex-col gap-4 rounded-xl border border-line bg-white p-5">
          <div className="flex items-baseline justify-between">
            <SectionTitle>Xem trước · dòng {previewIndex}</SectionTitle>
            <span className="text-[12px] text-muted">{modeName}</span>
          </div>
          <div className="flex justify-center rounded-lg bg-stage p-4">
            <div className="shadow-[0_1px_2px_rgba(0,0,0,.12),0_6px_16px_rgba(0,0,0,.10)]">
              <PlateSvg layout={layout} mode={mode} pxPerMm={Math.min(260 / w, 150 / (mode === 'fold' ? 2 * h : h))} />
            </div>
          </div>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
            <dt className="text-muted">Loại biển</dt>
            <dd className="m-0 text-right font-semibold">{style.type === 'mica' ? 'Mica để bàn' : 'Đồng đế gỗ'}</dd>
            <dt className="text-muted">Bảng màu</dt>
            <dd className="m-0 flex items-center justify-end gap-2 font-semibold">
              <span aria-hidden="true" className="size-4 rounded-full border border-field" style={{ background: layout.textColor }} />
              <span aria-hidden="true" className="size-4 rounded-full border border-field" style={{ background: layout.bg }} />
              {style.type === 'mica' ? pal.title.split(' · ')[0] : 'Tuỳ chỉnh'}
            </dd>
            <dt className="text-muted">Font</dt>
            <dd className="m-0 text-right font-semibold">
              {getFont(style.fontId).short}
              {getFont(style.fontId).isDefault ? ' (mặc định)' : ''}
            </dd>
            <dt className="text-muted">Kích thước</dt>
            <dd className="m-0 text-right font-semibold">{sizeLabel}</dd>
            <dt className="text-muted">Giấy</dt>
            <dd className="m-0 text-right font-semibold">
              {paper.short} · {selected.length} trang
            </dd>
          </dl>
          <button type="button" onClick={() => go('editor')} className="inline-flex h-10 items-center justify-center rounded-lg border border-field bg-white text-[14px] font-semibold">
            Sửa kiểu in cho cả danh sách
          </button>
          <button
            type="button"
            onClick={() => openExport('list')}
            disabled={!selected.length}
            className="inline-flex h-11 items-center justify-center rounded-lg border-0 bg-brand text-[15px] font-semibold text-white disabled:opacity-40"
          >
            Xuất {selected.length} bảng đã chọn
          </button>
        </aside>
      </div>
    </div>
  );
}

function Step({ done, children }: { done?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 font-semibold text-ok-fg">
      <span className="inline-flex size-6 items-center justify-center rounded-full bg-ok-fg">
        {done && (
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5 9-10" />
          </svg>
        )}
      </span>
      {children}
    </li>
  );
}
