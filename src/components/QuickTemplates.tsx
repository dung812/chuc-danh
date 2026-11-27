import { useState } from 'react';
import { MAX_TEMPLATE_LENGTH } from '../lib/templates';
import { useStore } from '../store';
import { cx } from './ui';

/** "Mẫu nhanh": one click fills the 1-line text. "Sửa" lets the user add or remove their own chips. */
export function QuickTemplates() {
  const list = useStore((s) => s.quickTemplates);
  const current = useStore((s) => s.content.single);
  const patchContent = useStore((s) => s.patchContent);
  const add = useStore((s) => s.addQuickTemplate);
  const remove = useStore((s) => s.deleteQuickTemplate);
  const reset = useStore((s) => s.resetQuickTemplates);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const submit = () => {
    if (add(draft)) setDraft('');
  };
  const same = (a: string, b: string) => a.trim().toLocaleUpperCase('vi') === b.trim().toLocaleUpperCase('vi');

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span id="qt-title" className="text-[13px] font-medium text-ink2">
          Mẫu nhanh
        </span>
        <button type="button" onClick={() => setEditing((v) => !v)} aria-pressed={editing} className="border-0 bg-transparent p-0 text-[12px] font-semibold text-brand underline">
          {editing ? 'Xong' : 'Sửa danh sách'}
        </button>
      </div>

      {list.length === 0 && <p className="m-0 text-[12px] text-muted">Chưa có mẫu nào. Bấm "Sửa danh sách" để thêm.</p>}

      <div role="group" aria-labelledby="qt-title" className="flex flex-wrap gap-1.5">
        {list.map((t) =>
          editing ? (
            <span key={t} className="inline-flex h-8 items-center gap-1 rounded-full border border-field bg-white pl-3 pr-1 text-[12px] font-semibold">
              {t}
              <button
                type="button"
                onClick={() => remove(t)}
                aria-label={`Xoá mẫu ${t}`}
                className="inline-flex size-6 items-center justify-center rounded-full border-0 bg-transparent text-[16px] leading-none text-muted hover:bg-err-bg hover:text-err-fg"
              >
                ×
              </button>
            </span>
          ) : (
            <button
              key={t}
              type="button"
              aria-pressed={same(t, current)}
              onClick={() => patchContent({ single: t })}
              className={cx(
                'h-8 whitespace-nowrap rounded-full px-3 text-[12px] font-semibold',
                same(t, current) ? 'border-[1.5px] border-brand bg-brand-tint text-brand-dark' : 'border border-field bg-white text-ink',
              )}
            >
              {t}
            </button>
          ),
        )}
      </div>

      {editing && (
        <div className="flex flex-col gap-2 rounded-lg bg-page p-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              maxLength={MAX_TEMPLATE_LENGTH}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
              aria-label="Tên mẫu mới"
              placeholder="Ví dụ: BAN QUÂN LỰC"
              className="box-border h-9 min-w-0 flex-1 rounded-lg border border-field bg-white px-3 text-[13px]"
            />
            <button type="button" onClick={submit} disabled={!draft.trim()} className="h-9 rounded-lg border-0 bg-brand px-3 text-[13px] font-semibold text-white disabled:opacity-40">
              Thêm
            </button>
          </div>
          <button type="button" onClick={reset} className="self-start border-0 bg-transparent p-0 text-[12px] font-semibold text-brand underline">
            Khôi phục mẫu gốc
          </button>
          <p className="m-0 text-[12px] text-muted">Mẫu lưu trên máy này. Vẫn gõ tự do vào ô nội dung được.</p>
        </div>
      )}
    </div>
  );
}
