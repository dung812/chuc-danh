# In bảng chức danh

Web app thiết kế và in bảng chức danh (mica để bàn, đồng đế gỗ). Chạy hoàn toàn trên trình duyệt, không có server, dữ liệu không rời máy.

Trạng thái: **Phase 1** (khung app + giao diện theo design). Kế hoạch các phase: `docs/PLAN.md`.

## Chạy thử

Cần Node.js 20 trở lên (khuyến nghị 22, xem `.nvmrc`).

```bash
npm install
npm run dev        # mở http://localhost:5173
```

Các lệnh khác:

```bash
npm run build        # build ra thư mục dist/
npm run preview      # chạy thử bản build
npm test             # unit test (layout, co chữ, khổ giấy)
npm run typecheck
npm run check:fonts  # kiểm tra từng font có đủ dấu tiếng Việt
```

## Phase 1 có gì

- 3 màn hình: Từng bảng, Nhập từ Excel, Xuất file, đúng theo design đã chốt.
- Xem trước biển theo đúng tỉ lệ mm: Mica (3 bảng màu cố định) và Đồng đế gỗ (chỉnh màu tự do), 3 dòng hoặc 1 dòng, kích thước Lớn, Nhỏ hoặc tuỳ chỉnh (cm).
- Chế độ in: 1 mặt, Gập đôi (ô trên xoay 180°, tự chọn giấy A5/A4/A3), 2 trang (dán).
- Tự co chữ vừa khung bằng cách đo chữ thật, có chip báo ("Chức vụ co còn 83%", "xuống 2 dòng").
- 14 font, mặc định Sans-serif đậm hẹp. Font tự đóng gói trong app (không tải từ Google), đã kiểm tra đủ dấu tiếng Việt.

Chưa làm (các nút hiện thông báo "sẽ làm ở Phase N"): đọc file Excel thật, xuất PDF/PNG/SVG, in thật, tải font riêng, lưu kích thước, nhớ cài đặt, trang test màu.

## Tài liệu

- `AGENTS.md`: quy ước cho AI agent (tiếng Anh).
- `docs/SPEC.md`: yêu cầu đã chốt.
- `docs/PLAN.md`: các phase và checkpoint.
- `docs/DEPLOY.md`: deploy lên Cloudflare Pages.
