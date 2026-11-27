# In bảng chức danh

Web app thiết kế và in bảng chức danh (mica để bàn, đồng đế gỗ). Chạy hoàn toàn trên trình duyệt, không có server, dữ liệu không rời máy.

Trạng thái: **Phase 2** (màn hình Từng bảng đã đầy đủ, sẵn sàng deploy lần đầu). Kế hoạch các phase: `docs/PLAN.md`.

## Chạy thử

Cần Node.js 18 trở lên (khuyến nghị 22, xem `.nvmrc`).

```bash
npm install
npm run dev        # mở http://localhost:5173
```

Các lệnh khác:

```bash
npm run build        # build ra thư mục dist/
npm run preview      # chạy thử bản build
npm test             # unit test (layout, co chữ, khổ giấy, lưu cài đặt, font, kiểm tra chữ thiếu)
npm run typecheck
npm run check:fonts  # kiểm tra từng font có đủ dấu tiếng Việt (và ghi lại bảng chữ của từng font)
```

## Đã có

- 3 màn hình: Từng bảng, Nhập từ Excel, Xuất file, theo design đã chốt.
- Xem trước biển theo đúng tỉ lệ mm: Mica (3 bảng màu cố định) và Đồng đế gỗ (chỉnh màu tự do), 3 dòng hoặc 1 dòng, chế độ in 1 mặt, Gập đôi, 2 trang (dán).
- Tự co chữ vừa khung bằng cách đo chữ thật, có chip báo ("Chức vụ co còn 83%", "xuống 2 dòng").
- 14 font tự đóng gói (không tải từ Google), đều đủ dấu tiếng Việt.
- **Phase 2:**
  - Nhớ cài đặt lần dùng trước (loại biển, font, màu, kích thước, chế độ in, nội dung) trên máy này.
  - "Lưu kích thước này": đặt tên, lưu, xoá; ô số nhận dấu phẩy hoặc dấu chấm, báo lỗi nếu sai.
  - "Mẫu nhanh" cho biển 1 dòng (BAN TỔ CHỨC, ĐẠI BIỂU, ...): bấm là điền; sửa danh sách, thêm mẫu riêng.
  - Tải font riêng (.ttf, .otf) và dùng font cài trên máy (Chrome, Edge). Font được nhớ lại lần sau, kiểm tra đủ dấu tiếng Việt và quyền nhúng vào file.
  - Cảnh báo ngay khi font thiếu chữ đang dùng ("Font ... thiếu chữ: Ư Ớ").
  - Chưa nhập chữ thì biển hiện chữ gợi ý mờ ("HỌ VÀ TÊN").

Chưa làm (các nút hiện thông báo "sẽ làm ở Phase N"): đọc file Excel thật, xuất PDF/PNG/SVG, in thật, trang test màu.

## Tài liệu

- `AGENTS.md`: quy ước cho AI agent (tiếng Anh).
- `docs/SPEC.md`: yêu cầu đã chốt.
- `docs/PLAN.md`: các phase và checkpoint.
- `docs/DEPLOY.md`: deploy lên Cloudflare Pages.
