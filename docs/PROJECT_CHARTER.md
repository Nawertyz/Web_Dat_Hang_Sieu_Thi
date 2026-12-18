# Project Charter – LYN Mart v2

| Mục               | Nội dung                                                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dự án             | LYN Mart – website đặt hàng siêu thị (repo `Web_Dat_Hang_Sieu_Thi`)                                                                                                                                                                                |
| Vấn đề            | Bản 1 (ASP.NET Core + SQL Server) cần máy chủ Windows/SQL Server để chạy, có lỗ hổng truy cập dữ liệu khách hàng theo số điện thoại, lưu mật khẩu dạng rõ, lộ thông tin xác thực Gmail trong mã nguồn và hiển thị giá gốc/đếm ngược không có thật. |
| Mục tiêu sản phẩm | Khách đặt hàng tạp hóa trực tuyến an toàn; cửa hàng quản lý sản phẩm, đơn, khách, nhân viên và doanh thu trên một nguồn dữ liệu duy nhất.                                                                                                          |
| Mục tiêu kỹ thuật | Chạy trên Cloudflare Free (Workers + D1 + Static Assets), không cần máy chủ riêng; giữ nguyên hợp đồng API để giao diện hiện có tiếp tục hoạt động.                                                                                                |
| Đối tượng         | Khách mua lẻ (điện thoại là chủ yếu), quản trị viên cửa hàng, nhân viên (chỉ xem).                                                                                                                                                                 |
| Stakeholder       | Chủ dự án/chủ repo (phê duyệt), nhóm phát triển, khách hàng cuối.                                                                                                                                                                                  |

## Phạm vi

**In scope:** catalogue, giỏ hàng, đặt hàng COD/QR, khuyến mãi, theo dõi/hủy đơn, tài khoản (đăng ký, đăng nhập, hồ sơ, quên mật khẩu bằng mã email), quản trị sản phẩm/đơn/khách/nhân viên/báo cáo, email thông báo, webhook ngân hàng, chuyển SQL Server sang D1, kiểm thử, hồ sơ, triển khai Cloudflare.

**Out of scope:** cổng thanh toán Momo/VNPay thật (chỉ là nhãn phương thức như bản cũ), upload ảnh sản phẩm (bản cũ nhập tên file/URL), ứng dụng Android LYN Mart (repo riêng), đa cửa hàng.

## Deliverables

Mã nguồn Worker + giao diện đã chỉnh, migration D1, công cụ chuyển dữ liệu và đối soát, bộ test (unit, integration, E2E), CI/CD, README và hồ sơ trong `docs/`, báo cáo nghiệm thu.

## Ràng buộc, giả định, phụ thuộc

- Cloudflare Workers Free: 10 ms CPU/yêu cầu, 100.000 yêu cầu/ngày; D1 Free: 5 GB, 5 triệu dòng đọc/ngày, 100.000 dòng ghi/ngày (kiểm tra lại tại thời điểm vận hành).
- Dữ liệu production SQL Server thật **không có trong phạm vi được cấp**; dữ liệu đã chuyển là bộ dữ liệu trong `QuanLySieuThiOnline_FULL_DATA.sql`. Khi có bản export thật, chạy lại pipeline trong `scripts/migration/`.
- Gửi email phụ thuộc SMTP do chủ dự án cấp (mật khẩu ứng dụng Gmail mới).
- Push GitHub phụ thuộc quyền GitHub App cho repo này.

## Rủi ro

| Rủi ro                                               | Mức        | Giảm thiểu                                                             |
| ---------------------------------------------------- | ---------- | ---------------------------------------------------------------------- |
| Lộ mật khẩu Gmail/JWT trong lịch sử Git              | Cao        | Đã gỡ khỏi mã; đề nghị thu hồi mật khẩu ứng dụng và đổi webhook secret |
| Giới hạn 10 ms CPU với PBKDF2                        | Trung bình | 20.000 vòng lặp, lưu số vòng theo từng hash để nâng sau                |
| Webhook ngân hàng chưa được cấu hình trên domain mới | Trung bình | Cập nhật URL webhook SePay sau cutover                                 |
| D1 không có transaction tương tác                    | Trung bình | Batch nguyên tử + CHECK + token cập nhật, có test đồng thời            |

## Tiêu chí thành công

Tất cả luồng chính chạy trên Cloudflare với D1; không còn lỗ hổng Critical/High đã biết; dữ liệu đối soát khớp 100%; test bắt buộc PASS; hồ sơ đầy đủ. Các chỉ số kinh doanh (tỷ lệ chuyển đổi, số đơn/ngày) là **Proposed**, chưa được chủ dự án duyệt.

## Roadmap

1. Bảo mật + API trên Workers/D1 (xong) → 2. Hoàn thiện UI/UX và luồng quản trị (xong phần chính) → 3. Triển khai Cloudflare, cấu hình SMTP/webhook (chờ quyền) → 4. Cutover và tắt hệ thống cũ (chờ phê duyệt).

Người phê duyệt: chủ dự án (chưa ký – tài liệu này không thay thế phê duyệt).
