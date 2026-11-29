# In bảng chức danh

Web app thiết kế và in bảng chức danh (mica để bàn, đồng đế gỗ). Chạy hoàn toàn trên trình duyệt, không có server, dữ liệu không rời máy.

Trạng thái: **Phase 6** (hoàn thiện: dùng không cần mạng, test tự động, hướng dẫn). Việc còn lại của bạn: deploy lên Cloudflare (`docs/DEPLOY.md`) và in thử / mở thử bằng phần mềm khác (`docs/PRINT-TEST.md`). Kế hoạch các phase: `docs/PLAN.md`.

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
npm test             # unit test (layout, co chữ, khổ giấy, lưu cài đặt, font, kiểm tra chữ thiếu, PDF)
npm run typecheck
npm run e2e          # test end-to-end bằng Chrome (build trước, mất khoảng 1 phút)
npm run serve:dist   # chạy bản build với đúng header của Cloudflare, tại http://localhost:4180
npm run check:fonts  # kiểm tra từng font có đủ dấu tiếng Việt (và ghi lại bảng chữ của từng font)
```

## Đã có

- 3 màn hình: Từng bảng, Nhập từ Excel, Xuất file, theo design đã chốt.
- Xem trước biển theo đúng tỉ lệ mm: Mica (3 bảng màu có sẵn hoặc màu tuỳ chỉnh) và Đồng đế gỗ (chỉnh màu tự do), 3 dòng hoặc 1 dòng, chế độ in 1 mặt, 2 mặt (in hai mặt giấy), Gập đôi, 2 trang (dán).
- Tự co chữ vừa khung bằng cách đo chữ thật, có chip báo ("Chức vụ co còn 83%", "xuống 2 dòng").
- 14 font tự đóng gói (không tải từ Google), đều đủ dấu tiếng Việt.
- **Phase 2:**
  - Nhớ cài đặt lần dùng trước (loại biển, font, màu, kích thước, chế độ in, nội dung) trên máy này.
  - "Lưu kích thước này": đặt tên, lưu, xoá; ô số nhận dấu phẩy hoặc dấu chấm, báo lỗi nếu sai.
  - "Mẫu nhanh" cho biển 1 dòng (BAN TỔ CHỨC, ĐẠI BIỂU, ...): bấm là điền; sửa danh sách, thêm mẫu riêng.
  - Tải font riêng (.ttf, .otf) và dùng font cài trên máy (Chrome, Edge). Font được nhớ lại lần sau, kiểm tra đủ dấu tiếng Việt và quyền nhúng vào file.
  - Cảnh báo ngay khi font thiếu chữ đang dùng ("Font ... thiếu chữ: Ư Ớ").
  - Chưa nhập chữ thì biển hiện chữ gợi ý mờ ("HỌ VÀ TÊN").

- **Phase 3:**
  - **Xuất file → Tải PDF**: PDF đúng khổ giấy và đúng kích thước mm, chữ là chữ thật (tìm kiếm, copy được), font nhúng sẵn.
  - Xếp nhiều biển trên một tờ A4/A3 (chỉ kiểu 1 mặt, PDF và In ngay).
  - 4 kiểu: 1 mặt, 2 mặt (một tờ in hai mặt, mặt sau có thể xoay 180° và có thể có chữ riêng), Gập đôi (một tờ W × 2H, ô trên xoay 180°, tự chọn A5/A4/A3), 2 trang (dán).
  - Tuỳ chọn: vạch gập, dấu cắt, tràn lề 3 mm. "Số bản" ở màn Từng bảng.
  - **In ngay**: mở hộp thoại in của trình duyệt với khổ giấy đặt sẵn, lề 0, in đúng tỉ lệ.
  - Trước khi xuất hoặc in, app báo nếu font thiếu chữ hoặc còn dòng trống; font cấm nhúng thì không tạo PDF (vẫn in thẳng được).

- **Phase 4:**
  - **Nhập từ Excel**: chọn hoặc kéo thả file .xlsx hoặc .csv. App tự nhận dòng tiêu đề và các cột (Cấp bậc, Họ và tên, Chức vụ, Số bản), sửa được bằng ô chọn. Bỏ qua dòng trống, ô gộp được điền xuống các dòng, bỏ khoảng trắng thừa.
  - Có nút tải **file Excel mẫu**. Tối đa 500 người một lần (nhiều hơn thì báo và lấy 500 đầu tiên).
  - Mỗi dòng có trạng thái (sẵn sàng, tên dài, thiếu thông tin), xem trước, ô chọn, cột **Số bản** sửa được. Dòng thiếu thông tin mặc định không chọn.
  - **Tải PDF gộp** cả danh sách: mỗi người một hoặc nhiều trang theo Số bản, đúng thứ tự trong file, có thanh tiến độ.
  - File sai (không phải Excel, trống, đặt mật khẩu, hỏng) báo rõ bằng tiếng Việt. Danh sách chỉ nằm trong bộ nhớ, tải lại trang là mất (tên người không được lưu).

- **Phase 5:**
  - **Xuất file** đủ 4 định dạng: PDF gộp, ZIP (mỗi người 1 PDF, tên `01-Nguyen-Van-An.pdf`), SVG, PNG 300 hoặc 600 DPI (một biển thì ra file riêng, nhiều biển thì nén ZIP).
  - **Gửi xưởng hoặc nhà in**: PDF vector, chữ chuyển thành đường nét (không chứa font), màu CMYK. Cách đổi màu ghi trong `docs/COLOR.md`.
  - **Trang test màu** (PDF): in ra so với mẫu giấy chuẩn của đơn vị. Người quản lý vào **Chỉnh màu chuẩn** để sửa hai màu của từng bảng màu; lưu trên máy này, áp dụng cho xem trước, in và mọi file; có nút Khôi phục.

- **Phase 6:** dùng được khi không có mạng và cài như ứng dụng (báo khi có bản mới, người dùng tự chọn lúc cập nhật); màn hình báo lỗi thân thiện; danh sách Excel dài được hiện từng trang; kiểm tra khả năng truy cập (Lighthouse 100); bộ test tự động end-to-end; hướng dẫn cho người dùng `docs/HUONG-DAN.md`.

Chưa làm: _(các việc ngoài code)_ deploy lên Cloudflare, in thử, màu CMYK và chữ chuyển thành nét, trang test màu.

## Tài liệu

- `AGENTS.md`: quy ước cho AI agent (tiếng Anh).
- `docs/SPEC.md`: yêu cầu đã chốt.
- `docs/PLAN.md`: các phase và checkpoint.
- `docs/HUONG-DAN.md`: hướng dẫn sử dụng cho người dùng.
- `docs/DEPLOY.md`: deploy lên Cloudflare Pages từng bước.
- `docs/PRINT-TEST.md`: các phép thử cần làm bằng máy in và phần mềm khác.
- `docs/COLOR.md`: cách xử lý màu và đổi RGB sang CMYK.
