import { useStore, type Screen } from '../store';
import { cx, LockIcon } from './ui';

const TABS: { id: Screen; label: string }[] = [
  { id: 'editor', label: 'Từng bảng' },
  { id: 'import', label: 'Nhập từ Excel' },
  { id: 'export', label: 'Xuất file' },
];

export function Header() {
  const screen = useStore((s) => s.screen);
  const go = useStore((s) => s.go);
  return (
    <header className="no-print box-border flex h-14 flex-wrap items-center gap-8 border-b border-line bg-white px-6">
      <div className="flex items-center gap-2.5">
        <div aria-hidden="true" className="box-border h-5 w-[26px] rounded-[3px] border-2 border-yellow bg-[#E10F1A]" />
        <span className="text-[15px] font-bold tracking-[-0.01em]">In bảng chức danh</span>
      </div>
      <nav aria-label="Chức năng" className="flex h-14 gap-1">
        {TABS.map((t) => {
          const on = screen === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-current={on ? 'page' : undefined}
              onClick={() => go(t.id)}
              className={cx(
                'box-border flex items-center border-0 border-b-2 bg-transparent px-3.5 text-[14px]',
                on ? 'border-brand font-semibold' : 'border-transparent font-medium text-muted',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-2 text-[13px] text-muted">
        <LockIcon />
        Dữ liệu chỉ xử lý trên máy bạn, không tải lên server
      </div>
    </header>
  );
}
