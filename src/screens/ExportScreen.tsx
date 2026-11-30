import { useState } from 'react';
import { ColorCalibration } from '../components/ColorCalibration';
import { choiceClass, cx, SectionTitle, Segmented } from '../components/ui';
import { downloadExport, downloadTestPage, printNow } from '../lib/actions';
import { hasOwnBack } from '../lib/back';
import { effectiveMode, MODE_NAMES, nupOf, safeFileName } from '../lib/export';
import { pixelsFor } from '../lib/files/png';
import { getFont } from '../lib/fonts';
import { paletteOf } from '../lib/palettes';
import { computeSheet, duplexEdge, nupGrid, nupSupports, pageCount, sheetMargin, sheetPaper } from '../lib/sheet';
import { cmText, PRESETS, plateSizeMm } from '../lib/size';
import { useStore, type ExportFormat } from '../store';

/** `n` = number of plates (people). SVG and PNG come as a bare file for a single plate and as a ZIP for several. */
const FORMATS: { id: ExportFormat; title: string; rec?: boolean; desc: string; ext: (n: number) => string; line: (n: number, pages: number) => string; btn: (n: number, pages: number) => string }[] = [
  { id: 'pdf', title: 'PDF · 1 file gộp', rec: true, desc: 'Mỗi người 1 trang, đúng thứ tự trong danh sách. Vector, mở lên là in một lần.', ext: () => '.pdf', line: (_n, pages) => `1 file PDF, ${pages} trang`, btn: (_n, pages) => `Tải PDF · ${pages} trang` },
  { id: 'zip', title: 'ZIP · mỗi người 1 file PDF', desc: 'Tên file dạng 01-Nguyen-Van-An.pdf. Hợp khi cần gửi riêng từng người hoặc in rời.', ext: () => '.zip', line: (n) => `1 ZIP chứa ${n} file PDF`, btn: (n) => `Tải ZIP · ${n} file PDF` },
  { id: 'svg', title: 'SVG · vector', desc: 'Mỗi người 1 file (nén trong ZIP nếu nhiều người). Để gửi xưởng hoặc chỉnh tiếp trong Corel, Illustrator, Inkscape. Bật "Chuyển chữ thành đường nét" để mở ở đâu cũng đúng font.', ext: (n) => (n === 1 ? '.svg' : '-svg.zip'), line: (n) => (n === 1 ? '1 file SVG' : `1 ZIP chứa ${n} file SVG`), btn: (n) => (n === 1 ? 'Tải SVG' : `Tải ZIP · ${n} file SVG`) },
  { id: 'png', title: 'PNG · 300 hoặc 600 DPI', desc: 'Mỗi người 1 ảnh (nén trong ZIP nếu nhiều người). Để chèn vào Word hoặc Canva, không dùng để gửi xưởng.', ext: (n) => (n === 1 ? '.png' : '-png.zip'), line: (n) => (n === 1 ? '1 ảnh PNG' : `1 ZIP chứa ${n} ảnh PNG`), btn: (n) => (n === 1 ? 'Tải PNG' : `Tải ZIP · ${n} ảnh PNG`) },
];

export function ExportScreen() {
  const style = useStore((s) => s.style);
  const patchStyle = useStore((s) => s.patchStyle);
  const ex = useStore((s) => s.export);
  const patch = useStore((s) => s.patchExport);
  const setPurpose = useStore((s) => s.setPurpose);
  const people = useStore((s) => s.people);
  const selectedIds = useStore((s) => s.selectedIds);
  const progress = useStore((s) => s.exportProgress);
  const selectedPeople = people.filter((p) => selectedIds.includes(p.id));
  const selectedCount = selectedPeople.length;
  const source = useStore((s) => s.exportSource);
  const copies = useStore((s) => s.copies);
  const go = useStore((s) => s.go);
  const [busy, setBusy] = useState(false);
  const [calibrating, setCalibrating] = useState(false);

  const fromEditor = source === 'editor';
  // plates behind this screen: the plate being edited (x copies) or the selected rows of the list
  const n = fromEditor ? copies : selectedCount;
  const mode = effectiveMode(style);
  // copies of every selected person (the Excel list) or of the plate being edited
  const copiesTotal = fromEditor ? copies : selectedPeople.reduce((t, p) => t + p.copies, 0);
  const fmt = FORMATS.find((f) => f.id === ex.format)!;
  const shop = ex.purpose === 'shop';
  const pdfLike = ex.format === 'pdf' || ex.format === 'zip';
  const png = ex.format === 'png';
  // SVG and PNG carry no CMYK; a PNG is a picture, so it never has fonts or outlines
  const rgb = ex.color === 'rgb' || !pdfLike;
  const { w, h } = plateSizeMm(style);
  const marks = { foldLine: ex.foldLine, crop: ex.crop, bleed: ex.bleed };
  // several plates per sheet: only for a PDF of 1 mặt or gập đôi plates (a ZIP holds one file per person)
  const nupApplies = nupSupports(mode) && ex.format === 'pdf';
  const nupInfo = nupGrid(w, h, ex.nupPaper, marks, mode);
  const nupA3 = nupGrid(w, h, 'A3', marks, mode).perPage;
  const fold = mode === 'fold';
  const nupText = !nupSupports(mode)
    ? 'chỉ dùng cho PDF kiểu 1 mặt hoặc gập đôi (hiện đang chọn kiểu khác)'
    : ex.format !== 'pdf'
      ? 'chỉ dùng cho định dạng PDF · 1 file gộp'
      : nupInfo.perPage < 2
        ? `${fold ? `biển gập đôi (khi mở ra ${cmText(w)} × ${cmText(2 * h)} cm)` : 'biển này'} quá lớn: tờ ${ex.nupPaper} chỉ xếp được ${nupInfo.perPage} biển${ex.nupPaper === 'A4' && nupA3 >= 2 ? `; chọn A3 để xếp ${nupA3} biển` : ''}`
        : `mỗi tờ ${nupInfo.paper.short} xếp ${nupInfo.cols} × ${nupInfo.rows} = ${nupInfo.perPage} biển${fold ? ' gập đôi, có dấu cắt quanh từng biển' : ', có dấu cắt giữa các biển'}`;
  const nup = nupApplies ? nupOf(mode, { ...marks, nup: ex.nup, nupPaper: ex.nupPaper }, w, h) : null;
  const pages = pageCount(copiesTotal, mode, nup);
  const paper = nup ? nup.paper : sheetPaper(w, h, mode, marks);
  const font = getFont(style.fontId);
  const baseName = safeFileName(ex.fileName);
  const modeName = MODE_NAMES[mode];
  const download = async () => {
    setBusy(true);
    try {
      await downloadExport(source);
    } finally {
      setBusy(false);
    }
  };
  const typeLine = style.type === 'mica' ? `Mica · ${style.paletteId === 'custom' ? 'màu tuỳ chỉnh' : paletteOf(style).title.replace(' · ', ' ')}` : 'Đồng đế gỗ';
  const sizeLabel = style.presetId === 'custom' ? `${cmText(w)} × ${cmText(h)} cm` : PRESETS.find((x) => x.id === style.presetId)!.label.replace(' *', '');
  const canPrint = ex.format === 'pdf' && !shop;
  const pngSize = (() => {
    const m = sheetMargin(mode, { foldLine: ex.foldLine, crop: ex.crop, bleed: ex.bleed });
    const s = computeSheet(w, h, mode, { foldLine: ex.foldLine, crop: ex.crop, bleed: ex.bleed });
    return `${pixelsFor(s.trim.w + 2 * m, ex.dpi)} × ${pixelsFor(s.trim.h + 2 * m, ex.dpi)}`;
  })();

  const purposeCard = (id: 'print' | 'shop', title: string, desc: string) => (
    <button type="button" aria-pressed={ex.purpose === id} onClick={() => setPurpose(id)} className={cx('flex flex-col gap-2 rounded-xl p-4', choiceClass(ex.purpose === id))}>
      <span className="text-[15px] font-bold">{title}</span>
      <span className="text-[13px] font-normal leading-normal text-ink3">{desc}</span>
    </button>
  );

  const optionRow = (checked: boolean, onChange: () => void, strong: string, rest: string, disabled = false) => (
    <label className={cx('flex items-center gap-3 border-b border-line2 px-5 py-3.5 text-[14px]', disabled && 'opacity-50')}>
      <input type="checkbox" checked={checked && !disabled} disabled={disabled} onChange={onChange} className="m-0 size-4" />
      <span>
        <strong className="font-semibold">{strong}</strong> <span className="text-muted">{rest}</span>
      </span>
    </label>
  );

  return (
    <div className="flex flex-1 flex-wrap items-start gap-6 p-6">
      <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
        <div>
          <button type="button" onClick={() => go(fromEditor ? 'editor' : 'import')} className="border-0 bg-transparent p-0 text-[13px] font-semibold text-brand underline">
            {fromEditor ? '← Quay lại soạn biển' : '← Quay lại danh sách'}
          </button>
          <h1 className="m-0 mb-1 mt-2 text-[24px] font-bold tracking-[-0.02em]">{fromEditor ? `Xuất biển đang soạn (${n} bản)` : `Xuất ${n} bảng chức danh`}</h1>
          <p className="m-0 text-[14px] text-ink3">Chọn mục đích, app đặt sẵn định dạng và tuỳ chọn phù hợp. Bạn vẫn chỉnh lại được từng mục.</p>
        </div>

        <section className="flex flex-col gap-3">
          <SectionTitle>Mục đích</SectionTitle>
          <div role="group" aria-label="Mục đích" className="grid grid-cols-2 gap-3">
            {purposeCard('print', 'In giấy hoặc decal', 'Máy in văn phòng hoặc cửa hàng in. PDF, màu RGB, chữ giữ nguyên font.')}
            {purposeCard('shop', 'Gửi xưởng hoặc nhà in', 'Biển đồng, in offset. PDF vector, chữ chuyển thành đường nét, màu CMYK.')}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <SectionTitle>Định dạng file</SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            {FORMATS.map((f) => (
              <button key={f.id} type="button" aria-pressed={ex.format === f.id} onClick={() => patch({ format: f.id })} className={cx('flex flex-col gap-2 rounded-xl p-4', choiceClass(ex.format === f.id))}>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-bold">{f.title}</span>
                  {f.rec && <span className="rounded-full bg-yellow px-2 py-0.5 text-[11px] font-bold text-ink">Khuyến nghị</span>}
                </span>
                <span className="text-[13px] font-normal leading-normal text-ink3">{f.desc}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col rounded-xl border border-line bg-white">
          <h2 className="m-0 border-b border-line px-5 py-4 text-[12px] font-semibold uppercase tracking-[.06em] text-muted">Tuỳ chọn</h2>
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line2 px-5 py-4">
            <div className="flex-[1_1_260px]">
              <div className="text-[14px] font-semibold">Hệ màu</div>
              <p className="m-0 mt-1 text-[13px] leading-normal text-ink3">
                {!pdfLike
                  ? 'SVG và PNG luôn là màu RGB (hai định dạng này không có CMYK).'
                  : rgb
                    ? 'Phù hợp hầu hết máy in laser và phun màu văn phòng: máy tự đổi sang mực in.'
                    : 'Dùng khi gửi nhà in hoặc xưởng. Màu đỏ, vàng có thể trầm hơn khi xem trên màn hình. Cách đổi từ RGB sang CMYK ghi trong docs/COLOR.md.'}
              </p>
            </div>
            <div role="group" aria-label="Hệ màu" className={cx('flex rounded-lg bg-seg p-[3px]', !pdfLike && 'opacity-50')}>
              {(
                [
                  ['rgb', 'RGB · máy in văn phòng'],
                  ['cmyk', 'CMYK · nhà in, xưởng'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={(pdfLike ? ex.color : 'rgb') === v}
                  disabled={!pdfLike}
                  onClick={() => patch({ color: v })}
                  className={cx('h-[34px] whitespace-nowrap rounded-md border-0 px-3.5 text-[13px] font-semibold', (pdfLike ? ex.color : 'rgb') === v ? 'bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.18)]' : 'bg-transparent text-muted')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {optionRow(ex.outline || png, () => patch({ outline: !ex.outline }), 'Chuyển chữ thành đường nét (outline)', png ? 'ảnh PNG luôn là ảnh, không chứa font' : 'nên bật khi gửi xưởng: không lo thiếu font, nhưng chữ không sửa được nữa', png)}
          {optionRow(ex.foldLine, () => patch({ foldLine: !ex.foldLine }), 'Vạch gập ở giữa', mode === 'fold' ? 'đường đứt nét ở giữa và hai vạch nhỏ bên lề' : 'chỉ dùng khi in gập đôi (hiện đang chọn kiểu khác)', mode !== 'fold')}
          {mode === 'duplex' &&
            optionRow(style.flipBack, () => patchStyle({ flipBack: !style.flipBack }), 'Xoay mặt sau 180°', 'bật khi in thử thấy mặt sau bị ngược (máy in lật giấy theo cạnh còn lại)')}
          {optionRow(
            ex.nup,
            () => patch({ nup: !ex.nup, ...(ex.nup ? {} : { crop: true }) }),
            'Xếp nhiều biển trên một tờ',
            nupText,
            !nupApplies,
          )}
          {ex.nup && nupApplies && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line2 px-5 py-3.5">
              <div className="text-[14px] font-semibold">Khổ giấy</div>
              <Segmented
                label="Khổ giấy xếp biển"
                value={ex.nupPaper}
                onChange={(nupPaper) => patch({ nupPaper })}
                options={[
                  { value: 'A4', label: 'A4' },
                  { value: 'A3', label: 'A3' },
                ]}
                className="w-[160px]"
              />
            </div>
          )}
          {optionRow(ex.crop, () => patch({ crop: !ex.crop }), 'Dấu cắt', mode === 'duplex' ? 'nên bật khi in 2 mặt: cắt theo dấu là hai mặt khớp nhau' : 'ở bốn góc mỗi bảng để cắt đúng kích thước')}
          {optionRow(ex.bleed, () => patch({ bleed: !ex.bleed }), 'Tràn lề 3 mm', mode === 'duplex' ? 'nên bật khi in 2 mặt: hai mặt lệch nhau 1–2 mm vẫn không lộ viền trắng' : 'chỉ cần khi nhà in cắt xén cho bạn')}
          {png && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line2 px-5 py-3.5">
              <div className="flex-[1_1_260px]">
                <div className="text-[14px] font-semibold">Độ nét ảnh</div>
                <p className="m-0 mt-1 text-[13px] leading-normal text-ink3">
                  Ảnh {pngSize} điểm ảnh. 600 DPI nét hơn nhưng file nặng hơn. Độ nét được ghi trong file nên dán vào Word, Canva ra đúng kích thước.
                </p>
              </div>
              <div role="group" aria-label="Độ nét ảnh" className="flex rounded-lg bg-seg p-[3px]">
                {([300, 600] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={ex.dpi === d}
                    onClick={() => patch({ dpi: d })}
                    className={cx('h-[34px] whitespace-nowrap rounded-md border-0 px-3.5 text-[13px] font-semibold', ex.dpi === d ? 'bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.18)]' : 'bg-transparent text-muted')}
                  >
                    {d} DPI
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-4 px-5 py-3.5">
            <label htmlFor="fname" className="text-[14px] font-semibold">
              Tên file
            </label>
            <input
              id="fname"
              type="text"
              value={ex.fileName}
              onChange={(e) => patch({ fileName: e.target.value })}
              className="box-border h-10 max-w-[360px] flex-[1_1_240px] rounded-lg border border-field bg-white px-3 text-[14px]"
            />
          </div>
        </section>
      </main>

      <aside aria-label="Tóm tắt và hướng dẫn in" className="flex flex-none basis-[400px] flex-col gap-4">
        <section className="flex flex-col gap-4 rounded-xl border border-line bg-white p-5">
          <SectionTitle>Tóm tắt</SectionTitle>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-[14px]">
            {(
              [
                ['Loại biển', typeLine],
                ['Số bảng', fromEditor ? `1 biển × ${n} bản` : copiesTotal === n ? `${n} người` : `${n} người · ${copiesTotal} bản`],
                ['Kích thước', sizeLabel],
                ['Font', `${font.short} (${png ? 'đã vẽ thành ảnh' : ex.outline ? 'đã chuyển thành nét' : pdfLike ? 'nhúng vào file' : 'chữ thật, máy mở file cần có font'})`],
                ['Kiểu in', `${modeName}${nup ? ` · ${nup.perPage} biển/tờ` : ''} · giấy ${paper.short}`],
                ...(hasOwnBack(style, mode) ? [['Mặt sau', 'Chữ riêng (xem ở màn Từng bảng)']] : []),
                ['Màu', rgb ? 'RGB' : 'CMYK'],
                ['Bạn nhận', fmt.line(n, pages)],
                ...(ex.format === 'svg' || png ? ([['Số bản', 'mỗi người 1 file, không nhân bản']] as const) : []),
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="m-0 text-right font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            disabled={!n || busy}
            onClick={download}
            className="h-12 rounded-lg border-0 bg-brand text-[15px] font-semibold text-white disabled:opacity-40"
          >
            {busy ? (progress && progress.total > 1 ? `Đang tạo file... ${progress.done}/${progress.total} ${ex.format === 'pdf' ? 'trang' : 'file'}` : 'Đang tạo file...') : fmt.btn(n, pages)}
          </button>
          {busy && progress && progress.total > 1 && (
            <div role="progressbar" aria-label="Tiến độ tạo file" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} className="h-2 overflow-hidden rounded-full bg-seg">
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((100 * progress.done) / progress.total)}%` }} />
            </div>
          )}
          {canPrint && (
            <button type="button" onClick={() => printNow(source)} className="h-[42px] rounded-lg border border-field bg-white text-[14px] font-semibold">
              Mở hộp thoại in ngay
            </button>
          )}
          <div className="text-[12px] leading-normal text-muted">
            File lưu tên: <strong className="font-semibold text-ink">{baseName + fmt.ext(n)}</strong>
          </div>
        </section>

        {shop && (
          <section className="flex flex-col gap-2 rounded-xl border border-[#b9cfee] bg-[#eaf1fb] p-5">
            <h2 className="m-0 text-[15px] font-bold">Gửi xưởng</h2>
            <p className="m-0 text-[13px] leading-[1.55] text-[#2b3a55]">
              PDF vector với chữ đã chuyển thành đường nét thường mở được trong Corel hoặc Illustrator mà không lỗi font. Nên hỏi xưởng định dạng họ nhận, rồi chọn PDF hoặc SVG tương ứng.
            </p>
          </section>
        )}

        <section className="flex flex-col gap-3 rounded-xl border border-[#f0dc9b] bg-[#fff8e1] p-5">
          <h2 className="m-0 text-[15px] font-bold">Trước khi in, để ra giống mẫu</h2>
          <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-[13px] leading-normal text-ink2">
            <li>
              Chọn in <strong className="font-semibold">Màu</strong>, không chọn Đen trắng.
            </li>
            <li>
              Tỷ lệ <strong className="font-semibold">100% (Actual size)</strong>, tắt "Fit to page", nếu không kích thước sẽ sai.
            </li>
            <li>Tắt chế độ tiết kiệm mực. Dùng giấy dày hơn giấy văn phòng thường để bảng đứng vững.</li>
            {mode === 'duplex' && (
              <li>
                In 2 mặt: bật <strong>In hai mặt</strong>, chọn <strong>Lật theo cạnh {duplexEdge(paper, style.flipBack) === 'short' ? 'ngắn' : 'dài'}</strong>. Giấy từ 120 g/m² để màu không thấm sang mặt kia.
              </li>
            )}
            <li>{mode === 'duplex' ? 'In thử 1 tờ, soi lên đèn xem hai mặt có khớp không, rồi mới in cả loạt.' : 'In thử 1 trang trước khi in cả loạt.'}</li>
          </ol>
          <button type="button" onClick={() => void downloadTestPage()} className="self-start border-0 bg-transparent p-0 text-[13px] font-semibold text-brand underline">
            Tải trang test màu (đỏ, vàng, viền)
          </button>
          <button type="button" onClick={() => setCalibrating(true)} className="self-start border-0 bg-transparent p-0 text-[13px] font-semibold text-brand underline">
            Chỉnh màu chuẩn (dành cho người quản lý)
          </button>
        </section>

        <section className="flex flex-col gap-1.5 rounded-xl border border-line bg-white p-5">
          <h2 className="m-0 text-[15px] font-bold">In một cú bấm cho máy cố định</h2>
          <p className="m-0 text-[13px] leading-[1.55] text-ink3">
            Nâng cao: tạo shortcut Chrome có thêm cờ <strong className="font-semibold">--kiosk-printing</strong>, bấm "In ngay" là ra thẳng máy in mặc định, không hỏi. Chỉ nên dùng trên máy có máy in cố định.
          </p>
        </section>
      </aside>
      {calibrating && <ColorCalibration onClose={() => setCalibrating(false)} />}
    </div>
  );
}

