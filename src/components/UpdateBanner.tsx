import { useState } from 'react';
import { useStore } from '../store';

/** "Có phiên bản mới": the new version waits until the user chooses to reload. */
export function UpdateBanner() {
  const apply = useStore((s) => s.applyUpdate);
  const hasList = useStore((s) => s.imp !== null);
  const [later, setLater] = useState(false);
  if (!apply || later) return null;
  const go = () => {
    if (hasList && !window.confirm('Cập nhật sẽ tải lại trang và xoá danh sách Excel đang mở (bạn phải chọn lại file). Tiếp tục?')) return;
    void apply();
  };
  return (
    <div role="status" className="no-print fixed bottom-4 left-4 z-50 flex max-w-[360px] flex-col gap-2 rounded-xl border border-line bg-white p-4 text-[13px] shadow-lg">
      <strong className="text-[14px]">Có phiên bản mới của app</strong>
      <span className="leading-normal text-ink3">Bấm Cập nhật để dùng bản mới. Trang sẽ tải lại, nên hãy xuất file đang làm dở trước.</span>
      <div className="flex gap-2">
        <button type="button" onClick={go} className="h-9 rounded-lg border-0 bg-brand px-4 text-[13px] font-semibold text-white">
          Cập nhật
        </button>
        <button type="button" onClick={() => setLater(true)} className="h-9 rounded-lg border border-field bg-white px-4 text-[13px] font-semibold">
          Để sau
        </button>
      </div>
    </div>
  );
}
