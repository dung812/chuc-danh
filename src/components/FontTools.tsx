import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { FontDef } from '../lib/fonts';
import { listLocalFonts, localFontsSupported, LocalFontsError, type LocalFontEntry } from '../lib/localFonts';
import { useStore } from '../store';
import { cx } from './ui';

const dashed = 'h-9 min-w-0 flex-[1_1_auto] whitespace-nowrap rounded-lg border-[1.5px] border-dashed border-[#9a958a] bg-white px-2 text-[13px] font-semibold text-brand-dark';

/** Buttons under the font list: upload a font file, or pick a font installed on this computer. */
export function FontAdders() {
  const addFont = useStore((s) => s.addFont);
  const notify = useStore((s) => s.notify);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const supported = localFontsSupported();

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = ''; // lets the same file be chosen again
    setBusy(true);
    for (const f of files) {
      if (!/\.(ttf|otf)$/i.test(f.name)) {
        notify(`"${f.name}" không phải file font .ttf hoặc .otf.`);
        continue;
      }
      await addFont(await f.arrayBuffer(), { label: '', source: 'upload', fileName: f.name });
    }
    setBusy(false);
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept=".ttf,.otf,font/ttf,font/otf" multiple onChange={onFiles} className="hidden" aria-label="Chọn file font" tabIndex={-1} />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className={cx(dashed, 'disabled:opacity-50')}>
          {busy ? 'Đang đọc font...' : '+ Tải font (.ttf, .otf)'}
        </button>
        <button
          type="button"
          onClick={() => setPicker(true)}
          disabled={!supported}
          title={supported ? undefined : 'Trình duyệt này chưa hỗ trợ'}
          className={cx(dashed, 'disabled:cursor-not-allowed disabled:opacity-50')}
        >
          + Dùng font cài trên máy
        </button>
      </div>
      {!supported && (
        <p className="m-0 text-[12px] leading-normal text-muted">
          "Dùng font cài trên máy" chỉ chạy trên Chrome hoặc Edge bản mới, mở bằng địa chỉ https. Trình duyệt khác: bấm "Tải font" rồi chọn file font trong thư mục Fonts của Windows.
        </p>
      )}
      {picker && <LocalFontPicker onClose={() => setPicker(false)} />}
    </>
  );
}

/** Modal list of the fonts installed on this computer (after the browser's permission prompt). */
function LocalFontPicker({ onClose }: { onClose: () => void }) {
  const addFont = useStore((s) => s.addFont);
  const dlg = useRef<HTMLDialogElement>(null);
  const [fonts, setFonts] = useState<LocalFontEntry[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState('');

  useEffect(() => {
    dlg.current?.showModal();
    let alive = true;
    listLocalFonts()
      .then((l) => alive && setFonts(l))
      .catch((e) => {
        if (!alive) return;
        const code = e instanceof LocalFontsError ? e.code : 'other';
        setError(
          code === 'denied'
            ? 'Bạn chưa cho phép đọc danh sách font. Đóng hộp này, bấm lại "Dùng font cài trên máy" và chọn Cho phép (Allow).'
            : code === 'unsupported'
              ? 'Trình duyệt này chưa hỗ trợ. Hãy dùng Chrome hoặc Edge bản mới.'
              : 'Không đọc được danh sách font. Hãy thử lại hoặc dùng "Tải font".',
        );
      });
    return () => {
      alive = false;
    };
  }, []);

  const shown = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('vi');
    const list = t ? (fonts ?? []).filter((f) => f.fullName.toLocaleLowerCase('vi').includes(t)) : (fonts ?? []);
    return list;
  }, [fonts, q]);
  const LIMIT = 120;

  const pick = async (f: LocalFontEntry) => {
    setAdding(f.fullName);
    try {
      const ok = await addFont(await f.read(), { label: f.fullName, source: 'local', fileName: f.fullName });
      if (ok) onClose();
    } catch {
      useStore.getState().notify('Không đọc được font này. Hãy chọn font khác.');
    }
    setAdding('');
  };

  return (
    <dialog
      ref={dlg}
      onClose={onClose}
      onClick={(e) => e.target === dlg.current && onClose()}
      aria-labelledby="lf-title"
      className="m-auto w-[min(480px,92vw)] rounded-xl border border-line bg-white p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="lf-title" className="m-0 text-[16px] font-bold">
            Chọn font cài trên máy
          </h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="size-8 rounded-lg border-0 bg-transparent text-[20px] leading-none text-muted">
            ×
          </button>
        </div>
        {error ? (
          <p role="alert" className="m-0 rounded-lg bg-err-bg p-3 text-[13px] leading-normal text-err-fg">
            {error}
          </p>
        ) : !fonts ? (
          <p className="m-0 text-[13px] text-muted">Đang đọc danh sách font... Nếu trình duyệt hỏi quyền, hãy bấm Cho phép.</p>
        ) : (
          <>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={`Gõ tên font để lọc (có ${fonts.length} font)`}
              aria-label="Lọc font theo tên"
              autoFocus
              className="box-border h-10 w-full rounded-lg border border-field bg-white px-3 text-[14px]"
            />
            <ul className="m-0 flex max-h-[320px] list-none flex-col gap-1 overflow-y-auto p-0">
              {shown.slice(0, LIMIT).map((f) => (
                <li key={f.fullName}>
                  <button
                    type="button"
                    disabled={!!adding}
                    onClick={() => pick(f)}
                    className="box-border flex w-full items-center justify-between gap-3 rounded-lg border border-line2 bg-white px-3 py-2 text-left text-[13px] font-medium hover:bg-brand-soft disabled:opacity-50"
                  >
                    <span className="truncate">{f.fullName}</span>
                    {adding === f.fullName && <span className="text-[12px] text-muted">Đang thêm...</span>}
                  </button>
                </li>
              ))}
            </ul>
            {shown.length === 0 && <p className="m-0 text-[13px] text-muted">Không có font nào khớp.</p>}
            {shown.length > LIMIT && <p className="m-0 text-[12px] text-muted">Đang hiện {LIMIT} font đầu. Gõ thêm để lọc.</p>}
            <p className="m-0 text-[12px] leading-normal text-muted">Font được sao chép vào app trên máy này (không gửi đi đâu). Chọn đúng kiểu chữ đậm nếu cần, ví dụ "Times New Roman Bold".</p>
          </>
        )}
      </div>
    </dialog>
  );
}

/** What to know about the selected font of the user: missing Vietnamese letters, embedding rights. */
export function CustomFontNotes({ font }: { font: FontDef }) {
  const info = font.custom;
  if (!info) return null;
  const miss = info.missingVietnamese;
  return (
    <div className="flex flex-col gap-2">
      {miss.length ? (
        <p role="alert" className="m-0 rounded-lg bg-err-bg p-3 text-[12px] leading-normal text-err-fg">
          Font này thiếu {miss.length} chữ tiếng Việt, ví dụ: <strong className="font-bold">{miss.slice(0, 14).join(' ')}</strong>
          {miss.length > 14 ? ' ...' : ''}. Tên có các chữ này sẽ bị lỗi khi in. Nên chọn font khác.
        </p>
      ) : (
        <p className="m-0 rounded-lg bg-ok-bg p-3 text-[12px] leading-normal text-ok-fg">Font này đủ dấu tiếng Việt.</p>
      )}
      {!info.embeddable && (
        <p role="alert" className="m-0 rounded-lg bg-warn-bg p-3 text-[12px] leading-normal text-warn-fg">
          Nhà làm font không cho nhúng font này vào file PDF. Xem trên màn hình thì bình thường, nhưng file xuất ra có thể bị lỗi chữ. Nên dùng font khác để xuất file.
        </p>
      )}
    </div>
  );
}
