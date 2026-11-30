import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import { PlateSvg } from '../components/PlatePreview';
import { Check, cx, Pill, SectionTitle } from '../components/ui';
import { columnLabel, columnsWithData, type Field } from '../lib/excel/parse';
import { makeTemplate } from '../lib/excel/read';
import { currentSheet } from '../lib/excel/state';
import { effectiveMode, MODE_NAMES, nupOf, saveBlob } from '../lib/export';
import { getFont } from '../lib/fonts';
import { computeLayout, missingField } from '../lib/layout';
import { MAX_COPIES } from '../lib/limits';
import { canvasMeasurer, useFontsReady, useLayout } from '../lib/measure';
import { paletteOf, usesFreeColors } from '../lib/palettes';
import { pageCount, sheetPaper } from '../lib/sheet';
import { cmText, PRESETS, plateSizeMm } from '../lib/size';
import type { NoteLevel, Person, PlateStyle } from '../lib/types';
import { useStore } from '../store';

interface Status {
  level: NoteLevel;
  label: string;
}

const SHRINK_FLAG = 0.75;
const FIRST_ROWS = 200;
const MORE_ROWS = 100;
const FIELD_NAME = { rank: 'cấp bậc', name: 'họ tên', role: 'chức vụ' } as const;

const contentOf = (p: Person) => ({ rank: p.rank, name: p.name, role: p.role, single: p.name });

function personStatus(style: PlateStyle, p: Person): Status {
  const content = contentOf(p);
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

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function ImportScreen() {
  const style = useStore((s) => s.style);
  const imp = useStore((s) => s.imp);
  const busy = useStore((s) => s.importBusy);
  const error = useStore((s) => s.importError);
  const notes = useStore((s) => s.importNotes);
  const people = useStore((s) => s.people);
  const selectedIds = useStore((s) => s.selectedIds);
  const previewId = useStore((s) => s.previewId);
  const toggle = useStore((s) => s.toggleSelected);
  const selectIds = useStore((s) => s.selectIds);
  const setPreview = useStore((s) => s.setPreview);
  const setPersonCopies = useStore((s) => s.setPersonCopies);
  const movePerson = useStore((s) => s.movePerson);
  const nudgePerson = useStore((s) => s.nudgePerson);
  const resetOrder = useStore((s) => s.resetOrder);
  const loadFile = useStore((s) => s.loadFile);
  const setOptions = useStore((s) => s.setImportOptions);
  const go = useStore((s) => s.go);
  const openExport = useStore((s) => s.openExport);
  const exportOptions = useStore((s) => s.export);
  const notify = useStore((s) => s.notify);

  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  // a long list is shown in pages of 100 after the first 200 rows: the table stays quick, selection and export still cover everyone
  const [shown, setShown] = useState(FIRST_ROWS);

  const { version: fontsV } = useFontsReady(style.fontId, people.flatMap((p) => [p.rank, p.name, p.role]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => people.map((p) => ({ p, st: personStatus(style, p) })), [people, style, fontsV]);
  const count = (l: NoteLevel) => rows.filter((r) => r.st.level === l).length;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selected = people.filter((p) => selectedSet.has(p.id));
  const preview = people.find((p) => p.id === previewId) ?? people[0];
  const previewIndex = preview ? preview.row : 0;

  const { w, h } = plateSizeMm(style);
  const mode = effectiveMode(style);
  const layout = useLayout(style, preview ? contentOf(preview) : { rank: '', name: '', role: '', single: '' });
  const pal = paletteOf(style);
  const sizeLabel = style.presetId === 'custom' ? `${cmText(w)} × ${cmText(h)} cm` : PRESETS.find((x) => x.id === style.presetId)!.label.replace(' *', '');
  const modeName = MODE_NAMES[mode];
  const copiesTotal = selected.reduce((n, p) => n + p.copies, 0);
  // several plates per sheet, when it was switched on in the Export screen
  const nup = exportOptions.format === 'pdf' ? nupOf(mode, exportOptions, w, h) : null;
  const pages = pageCount(copiesTotal, mode, nup);
  const paper = nup ? nup.paper : sheetPaper(w, h, mode, exportOptions);

  const sheet = imp ? currentSheet(imp) : null;
  const nameMissing = !!imp && imp.mapping.name < 0;
  const guessed = !!imp && imp.headerRow < 0 && imp.detectedHeaderRow < 0;
  const columns = useMemo(() => (sheet ? columnsWithData(sheet.rows) : []), [sheet]);

  const allSelected = people.length > 0 && selected.length === people.length;
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selected.length > 0 && !allSelected;
  }, [selected.length, allSelected]);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // the same file can be chosen again after fixing it in Excel
    if (f) void loadFile(f);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void loadFile(f);
  };
  const downloadTemplate = async () => {
    try {
      saveBlob(new Blob([await makeTemplate() as BlobPart], { type: XLSX_MIME }), 'mau-danh-sach-bang-chuc-danh.xlsx');
    } catch {
      notify('Không tạo được file mẫu. Hãy thử lại.');
    }
  };

  // a new file starts at the top again
  useEffect(() => setShown(FIRST_ROWS), [imp]);
  const grid = 'grid grid-cols-[22px_28px_40px_92px_minmax(0,1.4fr)_minmax(0,1.2fr)_60px_176px] items-center gap-2';
  // drag and drop of a row (the grip button); the keyboard uses Alt + arrow keys on the same button
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const reordered = people.some((p, i) => i > 0 && p.row < people[i - 1].row);
  const mapSelect = (field: Field, id: string, label: string, optional?: boolean) => (
    <div key={id} className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-ink2">
        {label}
      </label>
      <select
        id={id}
        value={imp!.mapping[field]}
        onChange={(e) => setOptions({ mapping: { [field]: Number(e.target.value) } })}
        aria-invalid={field === 'name' && nameMissing ? true : undefined}
        className={cx('h-10 rounded-lg bg-white px-2.5 text-[14px]', field === 'name' && nameMissing ? 'border-[1.5px] border-err-fg' : 'border border-field')}
      >
        <option value={-1}>{optional ? '— Không có —' : '— Chọn cột —'}</option>
        {columns.map((c) => (
          <option key={c} value={c}>
            {columnLabel(sheet!.rows, imp!.headerRow, c)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <main
      className={cx('flex flex-1 flex-col', drag && 'bg-brand-tint')}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
      onDrop={onDrop}
    >
      <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.csv,.txt,.xls" onChange={pick} className="hidden" aria-label="Chọn file Excel" tabIndex={-1} />
      <div className="no-print flex flex-wrap items-center justify-between gap-6 px-6 pb-1 pt-5">
        <div>
          <h1 className="m-0 text-[24px] font-bold tracking-[-0.02em]">Nhập từ Excel</h1>
          <p className="m-0 mt-1 text-[14px] text-ink3">
            Mỗi dòng trong file là 1 bảng chức danh. Kiểu in (loại biển, bảng màu, font, kích thước) dùng chung cho cả danh sách.
          </p>
        </div>
        <ol className="m-0 flex list-none items-center gap-3 p-0 text-[13px]">
          <Step n={1} state={imp ? 'done' : 'current'}>
            Chọn file
          </Step>
          <li aria-hidden="true" className={cx('w-7 border-t-2', imp ? 'border-ok-fg' : 'border-field')} />
          <Step n={2} state={!imp ? 'todo' : nameMissing ? 'current' : 'done'}>
            Ghép cột
          </Step>
          <li aria-hidden="true" className={cx('w-7 border-t-2', imp && !nameMissing ? 'border-ink' : 'border-field')} />
          <Step n={3} state={imp && !nameMissing ? 'current' : 'todo'}>
            Kiểm tra &amp; xuất
          </Step>
        </ol>
      </div>

      <div className="flex flex-1 flex-wrap items-start gap-5 px-6 pb-6 pt-4">
        {/* file + column mapping */}
        <section aria-label="File và ghép cột" className="box-border flex flex-none basis-[280px] flex-col gap-[18px] rounded-xl border border-line bg-white p-5">
          <div className="flex flex-col gap-2.5">
            <SectionTitle>{imp ? 'File đã chọn' : 'Chọn file'}</SectionTitle>
            {imp ? (
              <div className="flex items-center gap-3 rounded-lg border border-field bg-surface2 p-3">
                <SheetIcon />
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold" title={imp.fileName}>
                    {imp.fileName}
                  </div>
                  <div className="text-[12px] text-muted">
                    {sheet!.name} · {people.length} dòng dữ liệu
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="flex flex-col items-center gap-2 rounded-lg border-[1.5px] border-dashed border-[#9a958a] bg-surface2 px-3 py-6 text-center disabled:opacity-60"
              >
                <SheetIcon />
                <span className="text-[14px] font-semibold text-brand-dark">{busy ? 'Đang đọc file...' : 'Chọn file Excel hoặc CSV'}</span>
                <span className="text-[12px] text-muted">hoặc kéo file thả vào trang này</span>
              </button>
            )}
            {imp && (
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="self-start border-0 bg-transparent p-0 text-[13px] font-semibold text-brand underline">
                {busy ? 'Đang đọc file...' : 'Đổi file khác'}
              </button>
            )}
            {error && (
              <p role="alert" className="m-0 rounded-lg bg-err-bg p-3 text-[13px] leading-normal text-err-fg">
                {error}
              </p>
            )}
            {imp && imp.sheets.length > 1 && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="sheet" className="text-[13px] font-medium text-ink2">
                  Trang tính
                </label>
                <select id="sheet" value={imp.sheetIndex} onChange={(e) => setOptions({ sheetIndex: Number(e.target.value) })} className="h-10 rounded-lg border border-field bg-white px-2.5 text-[14px]">
                  {imp.sheets.map((s, i) => (
                    <option key={i} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {imp && (
            <div className="flex flex-col gap-3">
              <SectionTitle>Ghép cột</SectionTitle>
              <p className="m-0 text-[12px] leading-normal text-muted">App tự nhận cột theo tiêu đề. Chỉ cần sửa nếu nhận sai.</p>
              {guessed && (
                <p className="m-0 rounded-lg bg-warn-bg p-2.5 text-[12px] leading-normal text-warn-fg">
                  Không thấy dòng tiêu đề, app đoán theo thứ tự cột: Cấp bậc, Họ và tên, Chức vụ. Kiểm tra lại các ô chọn bên dưới.
                </p>
              )}
              {mapSelect('rank', 'c1', 'Cấp bậc')}
              {mapSelect('name', 'c2', 'Họ và tên')}
              {mapSelect('role', 'c3', 'Chức vụ')}
              {mapSelect('copies', 'c4', 'Số bản (không bắt buộc)', true)}
              {nameMissing && (
                <p role="alert" className="m-0 text-[12px] font-medium text-err-fg">
                  Hãy chọn cột Họ và tên.
                </p>
              )}
              <Check checked={imp.headerRow >= 0} onChange={() => setOptions({ headerOn: imp.headerRow < 0 })}>
                Dòng đầu là tiêu đề cột
              </Check>
            </div>
          )}

          <div className="rounded-lg bg-page p-3 text-[12px] leading-[1.55] text-ink3">
            Chưa có file?{' '}
            <button type="button" onClick={downloadTemplate} className="border-0 bg-transparent p-0 font-semibold text-brand underline">
              Tải file Excel mẫu (.xlsx)
            </button>{' '}
            với 3 cột: Cấp bậc, Họ và tên, Chức vụ (thêm cột Số bản nếu cần in nhiều bản). Xoá 2 dòng ví dụ rồi nhập danh sách của bạn. Dòng trống tự bỏ qua.
          </div>
        </section>

        {/* list */}
        <section aria-label="Danh sách người" className="box-border min-w-0 flex-[999_1_520px] overflow-hidden rounded-xl border border-line bg-white">
          {!imp ? (
            <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <h2 className="m-0 text-[16px] font-bold">Chưa có danh sách</h2>
              <p className="m-0 max-w-[420px] text-[14px] leading-normal text-ink3">
                Chọn file Excel (.xlsx) hoặc CSV có các cột Cấp bậc, Họ và tên, Chức vụ. Danh sách chỉ đọc trên máy này, không gửi đi đâu.
              </p>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="mt-1 inline-flex h-11 items-center rounded-lg border-0 bg-brand px-5 text-[15px] font-semibold text-white disabled:opacity-60">
                {busy ? 'Đang đọc file...' : 'Chọn file Excel hoặc CSV'}
              </button>
              <p className="m-0 text-[13px] text-muted">
                Hoặc làm từng biển một ở{' '}
                <button type="button" onClick={() => go('editor')} className="border-0 bg-transparent p-0 font-semibold text-brand underline">
                  màn Từng bảng
                </button>
                .
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
                <h2 className="m-0 text-[16px] font-bold">{people.length} người</h2>
                <Pill level="ok">{count('ok')} sẵn sàng</Pill>
                {count('warn') > 0 && <Pill level="warn">{count('warn')} tên dài</Pill>}
                {count('err') > 0 && <Pill level="err">{count('err')} thiếu thông tin</Pill>}
                <span className="ml-auto text-[13px] text-muted">Bấm vào một dòng để xem trước bên phải</span>
              </div>
              {(notes.truncated || notes.skippedBlank > 0 || sheet!.rawTruncated) && (
                <div className="flex flex-col gap-1 border-b border-line bg-surface2 px-5 py-2.5 text-[12px] leading-normal text-ink3">
                  {notes.truncated && (
                    <span role="alert" className="font-semibold text-warn-fg">
                      File có {sheet!.rawTruncated ? 'hơn ' : ''}
                      {notes.total} người. App chỉ lấy {people.length} người đầu tiên. Hãy chia file thành nhiều file nhỏ rồi nhập từng file.
                    </span>
                  )}
                  {notes.skippedBlank > 0 && <span>Đã bỏ qua {notes.skippedBlank} dòng trống.</span>}
                </div>
              )}
              {people.length === 0 ? (
                <div className="px-6 py-12 text-center text-[14px] text-ink3">
                  {nameMissing ? 'Chọn cột Họ và tên ở bên trái để hiện danh sách.' : IMPORT_EMPTY}
                </div>
              ) : (
                <>
                  <div className={`${grid} border-b border-line bg-surface2 px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[.04em] text-muted`}>
                    <span aria-hidden="true" />
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => selectIds(allSelected ? [] : people.map((p) => p.id))}
                      aria-label="Chọn tất cả các dòng"
                      className="m-0 size-4"
                    />
                    <span title="Số dòng trong file Excel">Dòng</span>
                    <span>Cấp bậc</span>
                    <span>Họ và tên</span>
                    <span>Chức vụ</span>
                    <span title="Số bản in của người này">Số bản</span>
                    <span>Trạng thái</span>
                  </div>
                  {rows.slice(0, shown).map(({ p, st }) => (
                    // a click anywhere on the row shows its preview (mouse); the name is a real button for the keyboard and screen readers
                    <div
                      key={p.id}
                      onClick={() => setPreview(p.id)}
                      onDragOver={(e) => {
                        if (!dragId) return;
                        e.preventDefault();
                        if (overId !== p.id) setOverId(p.id);
                      }}
                      onDrop={(e) => {
                        if (!dragId) return;
                        e.preventDefault();
                        movePerson(dragId, p.id);
                        setDragId(null);
                        setOverId(null);
                      }}
                      className={`${grid} box-border h-11 cursor-pointer border-b border-line2 px-5 ${p.id === preview?.id ? 'bg-brand-tint' : ''} ${dragId === p.id ? 'opacity-40' : ''} ${overId === p.id && dragId && dragId !== p.id ? 'shadow-[inset_0_2px_0_var(--color-brand)]' : ''}`}
                    >
                      <button
                        type="button"
                        draggable
                        onClick={(e) => e.stopPropagation()}
                        onDragStart={(e) => {
                          setDragId(p.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', p.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setOverId(null);
                        }}
                        onKeyDown={(e) => {
                          if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                          e.preventDefault();
                          nudgePerson(p.id, e.key === 'ArrowUp' ? -1 : 1);
                          const btn = e.currentTarget;
                          requestAnimationFrame(() => btn.focus());
                        }}
                        aria-label={`Đổi vị trí dòng ${p.row}: kéo thả, hoặc nhấn Alt cùng mũi tên lên hoặc xuống`}
                        title="Kéo để đổi thứ tự (hoặc Alt + mũi tên)"
                        className="m-0 flex size-5 cursor-grab items-center justify-center border-0 bg-transparent p-0 text-muted active:cursor-grabbing"
                      >
                        <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
                          <circle cx="3" cy="3" r="1.4" />
                          <circle cx="9" cy="3" r="1.4" />
                          <circle cx="3" cy="8" r="1.4" />
                          <circle cx="9" cy="8" r="1.4" />
                          <circle cx="3" cy="13" r="1.4" />
                          <circle cx="9" cy="13" r="1.4" />
                        </svg>
                      </button>
                      <input
                        type="checkbox"
                        checked={selectedSet.has(p.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggle(p.id)}
                        aria-label={`Chọn dòng ${p.row}`}
                        className="m-0 size-4"
                      />
                      <span className="text-[13px] text-muted">{p.row}</span>
                      <Cell value={p.rank} needed={style.lines === 3} label={FIELD_NAME.rank} />
                      <button
                        type="button"
                        aria-pressed={p.id === preview?.id}
                        aria-label={`Xem trước dòng ${p.row}: ${p.name || 'chưa có tên'}`}
                        onClick={() => setPreview(p.id)}
                        className={cx('m-0 min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[14px] font-semibold', !p.name && 'italic text-err-fg')}
                        title={p.name || 'Thiếu họ tên'}
                      >
                        {p.name || 'Để trống'}
                      </button>
                      <Cell value={p.role} needed={style.lines === 3} label={FIELD_NAME.role} />
                      <CopiesInput value={p.copies} label={`Số bản của dòng ${p.row}`} onChange={(n) => setPersonCopies(p.id, n)} />
                      <span className="justify-self-start">
                        <Pill level={st.level}>{st.label}</Pill>
                      </span>
                    </div>
                  ))}
                  {reordered && (
                    <div className="flex flex-wrap items-center gap-3 border-b border-line2 bg-surface2 px-5 py-2.5 text-[13px] text-ink3">
                      Danh sách đã đổi thứ tự. File xuất ra theo đúng thứ tự đang hiện.
                      <button type="button" onClick={resetOrder} className="border-0 bg-transparent p-0 font-semibold text-brand underline">
                        Trả về thứ tự trong file
                      </button>
                    </div>
                  )}
                  {rows.length > shown && (
                    <div className="flex flex-wrap items-center gap-3 border-b border-line2 bg-surface2 px-5 py-3 text-[13px]">
                      <span className="text-ink3">
                        Đang hiện {shown} / {rows.length} dòng. Các dòng còn lại vẫn được chọn và xuất như bình thường.
                      </span>
                      <button type="button" onClick={() => setShown((n) => n + MORE_ROWS)} className="h-8 rounded-lg border border-field bg-white px-3 text-[13px] font-semibold">
                        Hiện thêm {Math.min(MORE_ROWS, rows.length - shown)} dòng
                      </button>
                      <button type="button" onClick={() => setShown(rows.length)} className="border-0 bg-transparent p-0 font-semibold text-brand underline">
                        Hiện tất cả
                      </button>
                    </div>
                  )}
                  <div className="bg-surface2 px-5 py-3 text-[12px] text-muted">
                    Dòng có tên hoặc chức vụ quá dài vẫn được in: app tự co chữ cho vừa khung, nếu quá dài thì xuống 2 dòng. Dòng thiếu thông tin mặc định không chọn.{' '}
                    <button
                      type="button"
                      onClick={() => selectIds(rows.filter((r) => r.st.level !== 'err').map((r) => r.p.id))}
                      className="border-0 bg-transparent p-0 font-semibold text-brand underline"
                    >
                      Chỉ chọn các dòng không lỗi
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>

        {/* preview + summary */}
        <aside aria-label="Xem trước" className="box-border flex flex-none basis-80 flex-col gap-4 rounded-xl border border-line bg-white p-5">
          <div className="flex items-baseline justify-between">
            <SectionTitle>{preview ? `Xem trước · dòng ${previewIndex}` : 'Xem trước'}</SectionTitle>
            <span className="text-[12px] text-muted">{modeName}</span>
          </div>
          <div className="flex min-h-[120px] items-center justify-center rounded-lg bg-stage p-4">
            {preview ? (
              <div className="shadow-[0_1px_2px_rgba(0,0,0,.12),0_6px_16px_rgba(0,0,0,.10)]">
                <PlateSvg layout={layout} mode={mode} pxPerMm={Math.min(260 / w, 150 / (mode === 'fold' ? 2 * h : h))} />
              </div>
            ) : (
              <span className="text-center text-[13px] text-muted">Bảng của từng người sẽ hiện ở đây sau khi chọn file.</span>
            )}
          </div>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
            <dt className="text-muted">Loại biển</dt>
            <dd className="m-0 text-right font-semibold">{style.type === 'mica' ? 'Mica để bàn' : 'Đồng đế gỗ'}</dd>
            <dt className="text-muted">Bảng màu</dt>
            <dd className="m-0 flex items-center justify-end gap-2 font-semibold">
              <span aria-hidden="true" className="size-4 rounded-full border border-field" style={{ background: layout.textColor }} />
              <span aria-hidden="true" className="size-4 rounded-full border border-field" style={{ background: layout.bg }} />
              {usesFreeColors(style) ? 'Tuỳ chỉnh' : pal.title.split(' · ')[0]}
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
              {paper.short} · {pages} trang
            </dd>
            {copiesTotal !== selected.length && (
              <>
                <dt className="text-muted">Số bản</dt>
                <dd className="m-0 text-right font-semibold">
                  {selected.length} người · {copiesTotal} bản
                </dd>
              </>
            )}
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
    </main>
  );
}

const IMPORT_EMPTY = 'Không thấy dòng dữ liệu nào dưới dòng tiêu đề. Kiểm tra lại cột đã chọn hoặc dòng đầu là tiêu đề.';

/** A cell of the table; an empty one that the plate needs is shown in red. */
function Cell({ value, needed, label, bold }: { value: string; needed: boolean; label: string; bold?: boolean }) {
  if (!value && needed) return <span className="truncate text-[14px] italic text-err-fg" title={`Thiếu ${label}`}>Để trống</span>;
  return (
    <span className={cx('truncate text-[14px]', bold && 'font-semibold')} title={value}>
      {value}
    </span>
  );
}

/** Number of copies of one person: type freely, the number is applied when it is valid and tidied on leaving the box. */
function CopiesInput({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      maxLength={3}
      aria-label={label}
      title={`Từ 1 đến ${MAX_COPIES} bản`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '');
        setText(t);
        if (t) onChange(parseInt(t, 10));
      }}
      onBlur={() => setText(String(value))}
      className="box-border h-8 w-full rounded-md border border-field bg-white px-1 text-center text-[13px]"
    />
  );
}

function SheetIcon() {
  return (
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1B5E34" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <path d="M14 3v6h6M9 13l6 6M15 13l-6 6" />
    </svg>
  );
}

function Step({ n, state, children }: { n: number; state: 'done' | 'current' | 'todo'; children: ReactNode }) {
  if (state === 'done') {
    return (
      <li className="flex items-center gap-2 font-semibold text-ok-fg">
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-ok-fg">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5 9-10" />
          </svg>
        </span>
        {children}
      </li>
    );
  }
  const current = state === 'current';
  return (
    <li aria-current={current ? 'step' : undefined} className={cx('flex items-center gap-2', current ? 'font-bold' : 'font-medium text-muted')}>
      <span className={cx('inline-flex size-6 items-center justify-center rounded-full text-[12px]', current ? 'bg-ink text-white' : 'bg-seg text-muted')}>{n}</span>
      {children}
    </li>
  );
}
