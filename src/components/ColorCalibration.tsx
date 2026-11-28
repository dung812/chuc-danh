import { useEffect, useRef, useState } from 'react';
import { cmykPercent, normalizeHex } from '../lib/color';
import { defaultPalette, type Palette } from '../lib/palettes';
import { usePalettes } from '../lib/usePalettes';
import { useStore } from '../store';
import { cx } from './ui';

/**
 * "Chỉnh màu chuẩn": for the unit's manager, after printing the colour test page. Changes the two colours of a Mica
 * palette (background, text and frame) on this computer; every plate, preview and file then uses them.
 * Not part of the normal flow: it is only reachable from the hint under "Trước khi in" on the Export screen.
 */
export function ColorCalibration({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const palettes = usePalettes();
  const overrides = useStore((s) => s.paletteOverrides);
  const resetAll = useStore((s) => s.resetAllPalettes);

  useEffect(() => dlg.current?.showModal(), []);

  return (
    <dialog
      ref={dlg}
      onClose={onClose}
      onClick={(e) => e.target === dlg.current && onClose()}
      aria-labelledby="cal-title"
      className="m-auto w-[min(640px,94vw)] rounded-xl border border-line bg-white p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      <div className="flex max-h-[90vh] flex-col gap-4 overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="cal-title" className="m-0 text-[17px] font-bold">
            Chỉnh màu chuẩn
          </h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="size-8 rounded-lg border-0 bg-transparent text-[20px] leading-none text-muted">
            ×
          </button>
        </div>
        <p className="m-0 rounded-lg bg-warn-bg p-3 text-[13px] leading-normal text-warn-fg">
          <strong>Dành cho người quản lý.</strong> Chỉ chỉnh sau khi đã in "trang test màu" và thấy màu in lệch so với mẫu của đơn vị. Màu mới áp dụng cho mọi biển Mica trên máy này: xem trước, in và xuất file. Người dùng thường không đổi được các màu này.
        </p>
        {palettes.map((p) => (
          <PaletteRow key={p.id} palette={p} calibrated={!!overrides[p.id]} />
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={resetAll} disabled={!Object.keys(overrides).length} className="h-10 rounded-lg border border-field bg-white px-4 text-[14px] font-semibold disabled:opacity-40">
            Khôi phục màu mặc định (cả 3 bảng màu)
          </button>
          <button type="button" onClick={onClose} className="h-10 rounded-lg border-0 bg-brand px-5 text-[14px] font-semibold text-white">
            Xong
          </button>
        </div>
      </div>
    </dialog>
  );
}

function PaletteRow({ palette: p, calibrated }: { palette: Palette; calibrated: boolean }) {
  const set = useStore((s) => s.setPaletteColors);
  const reset = useStore((s) => s.resetPalette);
  const def = defaultPalette(p.id);
  return (
    <section aria-label={p.title} className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span role="img" aria-label={`Mẫu: nền ${p.bg}, chữ và khung ${p.fg}`} className="relative box-border h-14 w-24 flex-none" style={{ background: p.bg }}>
          <span className="absolute inset-1 box-border flex items-center justify-center text-[19px] font-bold leading-none" style={{ border: `1.5px solid ${p.fg}`, color: p.fg }}>
            ĐẠI TÁ
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-bold">{p.title}</div>
          <div className="text-[12px] text-muted">{calibrated ? 'Đã chỉnh trên máy này' : 'Màu mặc định'}</div>
        </div>
        <button type="button" onClick={() => reset(p.id)} disabled={!calibrated} className="h-9 rounded-lg border border-field bg-white px-3 text-[13px] font-semibold disabled:opacity-40">
          Khôi phục
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 max-[520px]:grid-cols-1">
        <ColorField id={`${p.id}-bg`} label="Màu nền" value={p.bg} defaultValue={def.bg} onChange={(hex) => set(p.id, hex, p.fg)} />
        <ColorField id={`${p.id}-fg`} label="Màu chữ và khung" value={p.fg} defaultValue={def.fg} onChange={(hex) => set(p.id, p.bg, hex)} />
      </div>
    </section>
  );
}

function ColorField({ id, label, value, defaultValue, onChange }: { id: string; label: string; value: string; defaultValue: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = normalizeHex(text) !== null;
  const cmyk = cmykPercent(value).map((v, i) => 'CMYK'[i] + v).join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-ink2">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input type="color" value={value.toLowerCase()} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: chọn màu`} className="size-10 flex-none cursor-pointer rounded-lg border border-field bg-transparent p-0" />
        <input
          id={id}
          type="text"
          value={text}
          maxLength={7}
          spellCheck={false}
          aria-invalid={valid ? undefined : true}
          onChange={(e) => {
            setText(e.target.value);
            const hex = normalizeHex(e.target.value);
            if (hex) onChange(hex);
          }}
          onBlur={() => setText(value)}
          className={cx('box-border h-10 w-full min-w-0 rounded-lg bg-white px-3 font-mono text-[14px] uppercase', valid ? 'border border-field' : 'border-[1.5px] border-err-fg')}
        />
      </div>
      <span className="text-[12px] text-muted">
        Mặc định {defaultValue} · CMYK khi gửi xưởng: {cmyk}
      </span>
      {!valid && (
        <span role="alert" className="text-[12px] font-medium text-err-fg">
          Nhập mã màu 6 ký tự, ví dụ E10F1A.
        </span>
      )}
    </div>
  );
}
