import { Component, type ErrorInfo, type ReactNode } from 'react';
import { STORAGE_KEY } from '../lib/persist';

/**
 * Last line of defence: if a screen crashes the user gets a calm Vietnamese message and a way out, not a white page.
 * The saved settings are kept unless the user asks to clear them (a damaged setting is the one thing a reload cannot fix).
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  private reload = () => location.reload();
  private clearAndReload = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* storage not available: reload anyway */
    }
    location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-screen items-center justify-center bg-page p-6">
        <div role="alert" className="flex max-w-[480px] flex-col gap-4 rounded-xl border border-line bg-white p-6">
          <h1 className="m-0 text-[20px] font-bold">Có lỗi xảy ra</h1>
          <p className="m-0 text-[14px] leading-normal text-ink3">
            App gặp sự cố ngoài ý muốn. Dữ liệu của bạn vẫn nằm trên máy này, không bị gửi đi đâu. Hãy tải lại trang. Danh sách Excel đang mở (nếu có) sẽ phải chọn lại file.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={this.reload} className="h-11 rounded-lg border-0 bg-brand px-5 text-[15px] font-semibold text-white">
              Tải lại trang
            </button>
            <button type="button" onClick={this.clearAndReload} className="h-11 rounded-lg border border-field bg-white px-5 text-[14px] font-semibold">
              Xoá cài đặt đã lưu rồi tải lại
            </button>
          </div>
          <p className="m-0 text-[12px] leading-normal text-muted">Nếu lỗi cứ lặp lại, hãy chụp màn hình và gửi cho người phụ trách app.</p>
        </div>
      </main>
    );
  }
}
