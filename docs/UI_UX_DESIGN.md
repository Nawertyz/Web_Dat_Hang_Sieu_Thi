# UI/UX Design – LYN Mart v2

## 1. Audit giao diện cũ (quan sát trên trình duyệt thật, 390 px và 1440 px)

Ảnh trước: `docs/screenshots/before/`, ảnh sau: `docs/screenshots/after/` (chụp bằng `tests/e2e/screenshots.mjs`, Chrome, dữ liệu demo giống nhau).

| #     | Vấn đề                                                                                                                                                                              | Ảnh hưởng                                                      | Xử lý                                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| UX-01 | Trang quản trị hiển thị **dữ liệu giả cứng trong HTML** (KH001 "Nguyễn An", #ORDER1384, doanh thu đ5.420.000) và không tải dữ liệu thật vì script nhận diện trang theo đuôi `.html` | Quản trị sai hoàn toàn trên hosting có URL sạch                | Bỏ dữ liệu giả, hàng "Đang tải dữ liệu…", nhận diện trang không phụ thuộc `.html`              |
| UX-02 | "Giá gốc" gạch ngang = giá × 1,28 tự tính, dòng "Tiết kiệm được"                                                                                                                    | Thông tin giá sai sự thật                                      | Bỏ giá gốc giả và dòng tiết kiệm                                                               |
| UX-03 | Đồng hồ "Duy nhất hôm nay" đếm ngược tới nửa đêm, không gắn khuyến mãi nào                                                                                                          | Tạo khẩn cấp giả                                               | Thay bằng tiêu đề "Mua sắm theo danh mục"                                                      |
| UX-04 | Banner chính là ảnh quảng cáo của chuỗi siêu thị khác (logo, chương trình hội viên)                                                                                                 | Rủi ro bản quyền/nhận diện                                     | Thay bằng 3 banner SVG tự thiết kế, nội dung là chính sách thật của cửa hàng                   |
| UX-05 | Thao tác quản trị dùng chuỗi `prompt()` (thêm sản phẩm 8 hộp thoại, nhập mã loại bằng số)                                                                                           | Dễ nhập sai, không hủy được giữa chừng, không có thông báo lỗi | Form modal có nhãn, select danh mục/nhà cung cấp, kiểm tra trường, giữ dữ liệu khi API báo lỗi |
| UX-06 | Đổi trạng thái đơn bằng gõ chữ tự do                                                                                                                                                | Sai chính tả, chuyển trạng thái vô lý                          | Select chỉ gồm trạng thái kế tiếp hợp lệ + lịch sử trạng thái                                  |
| UX-07 | Header quản trị đỏ toàn khối, sidebar tối với icon cam, nút xanh/đỏ/xanh lá/vàng lẫn lộn                                                                                            | Nhiều màu cạnh tranh, khó biết hành động chính                 | Header trắng, sidebar sáng, một màu hành động chính, nút phá hủy viền đỏ                       |
| UX-08 | Quản trị trên điện thoại: sidebar chiếm cả màn hình                                                                                                                                 | Khó dùng trên di động                                          | Sidebar thành thanh tab cuộn ngang < 992 px, bảng cuộn ngang có chủ đích                       |
| UX-09 | Đỏ `#E30613` với chữ trắng 4,88:1, nhiều mã màu xám rải rác                                                                                                                         | Không nhất quán                                                | Design tokens `css/tokens.css`                                                                 |
| UX-10 | Quên mật khẩu đặt lại ngay bằng SĐT                                                                                                                                                 | Bảo mật                                                        | Luồng 2 bước với mã email, gợi ý rõ ràng                                                       |
| UX-11 | SĐT ở trang thanh toán sửa được nhưng đơn vẫn gắn tài khoản khác                                                                                                                    | Nhầm lẫn                                                       | Ô SĐT chỉ đọc, chú thích đổi ở hồ sơ                                                           |

## 2. Tham khảo

Không truy cập được trang web bên ngoài từ môi trường kiểm thử (proxy chặn), nên **không có quan sát trực tiếp** sản phẩm cùng lĩnh vực trong lượt này. Hướng thiết kế dựa trên nguyên tắc đã công bố của Shopify Polaris (trang quản trị: một hành động chính, bảng dày thông tin, màu trạng thái có nền nhạt), GitHub Primer (form có nhãn, lỗi đúng trường) và thói quen của các trang bán lẻ tạp hóa tại Việt Nam (đỏ thương hiệu ở header, lưới sản phẩm ảnh nền trắng). Đây là giả định thiết kế, chưa có khảo sát người dùng thật.

## 3. Hướng thị giác

Giữ nhận diện đỏ của LYN Mart nhưng trầm hơn; nền trung tính ấm để ảnh sản phẩm là điểm màu chính; không gradient, không glow; bo góc 6–12 px; chữ hệ thống (hỗ trợ tiếng Việt, không tải font).

## 4. Design tokens (`wwwroot/css/tokens.css`)

| Token                      | HEX               | Dùng cho                 | Cặp kiểm tra           | Tỷ lệ                      |
| -------------------------- | ----------------- | ------------------------ | ---------------------- | -------------------------- |
| --brand                    | #C8102E           | nút chính, giá, logo     | chữ trắng trên brand   | 5.88:1                     |
| --brand-hover / active     | #A50D26 / #8A0B20 | trạng thái nút           |                        |                            |
| --brand-50                 | #FDF2F3           | nền mục đang chọn        | brand trên brand-50    | 5.37:1                     |
| --bg                       | #F6F5F3           | nền trang                | brand trên bg          | 5.40:1                     |
| --surface                  | #FFFFFF           | thẻ, bảng                |                        |                            |
| --text                     | #1D2430           | chữ chính                | trên surface           | 15.59:1                    |
| --text-2                   | #3C4655           | chữ phụ                  | trên surface           | 9.55:1                     |
| --text-muted               | #5F6B7A           | nhãn, chú thích          | trên surface / bg      | 5.43 / 4.98:1              |
| --text-subtle              | #7C8794           | placeholder, chữ ≥ 18 px | trên surface           | 3.65:1 (chỉ chữ lớn)       |
| --border / --border-strong | #E7E4E0 / #D4D0CA | đường chia               | (không mang thông tin) |                            |
| --border-input             | #858D98           | viền ô nhập              | trên surface           | 3.35:1 (≥ 3:1 WCAG 1.4.11) |
| --success                  | #2E7D4F           | Còn hàng, đã thanh toán  | trên success-50        | 4.59:1                     |
| --warning                  | #9A5B00           | chờ thanh toán           | trên warning-50        | 5.01:1                     |
| --danger                   | #B42318           | hủy, xóa, lỗi            | trên danger-50         | 6.05:1                     |
| --info / --focus           | #1F5F8B           | liên kết sửa, viền focus | trên surface           | 6.84:1                     |

Huy hiệu trạng thái luôn có chữ (không chỉ dựa vào màu). Khoảng cách 4/8 px (`--space-*`), bo góc `--radius-sm/–/lg`, bóng nhẹ `--shadow-sm`.

## 5. Component và trạng thái

- Nút: chính (brand), phụ (viền xám), phá hủy (chữ đỏ, viền đỏ nhạt), vô hiệu (opacity 0.55, con trỏ cấm). Focus: viền 2 px `--focus`.
- Form: nhãn `for`, dấu * bắt buộc, gợi ý dưới ô, lỗi `role="alert"`, giữ giá trị khi lỗi, nút đổi chữ "Đang lưu…" và khóa để tránh gửi trùng.
- Modal: `role="dialog"`, `aria-modal`, Esc đóng, trả focus về nút đã mở.
- Bảng: tiêu đề nền nhạt, số `tabular-nums`, hàng hover, trạng thái đang tải.
- Banner: tự chạy 3,5 giây nhưng **tắt khi người dùng bật giảm chuyển động**; nút có `aria-label`.

## 6. Kiểm tra thị giác

| Trang (desktop 1440 / mobile 390)                                                        | Kết quả                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Trang chủ, chi tiết, giỏ, thanh toán, theo dõi, hồ sơ, đăng nhập, đăng ký, quên mật khẩu | Không lỗi console, không tràn ngang (script đo `scrollWidth`) |
| Quản trị: sản phẩm, đơn (cả 390 px), khách, nhân viên, báo cáo                           | Dữ liệu thật từ D1, không tràn ngang                          |

## 7. Giới hạn

- Chưa audit WCAG đầy đủ (trình đọc màn hình, toàn bộ phím tắt) – không tuyên bố đạt WCAG 2.2 AA toàn diện.
- Trang khách vẫn dùng bố cục cũ; mới chuẩn hóa màu, bỏ nội dung sai sự thật và sửa lỗi. Trang quản trị vẫn dùng Bootstrap 5.3 qua CDN cùng `admin.css`.
- Đánh giá thẩm mỹ là heuristic của nhóm phát triển, chưa có phản hồi người dùng thật.
