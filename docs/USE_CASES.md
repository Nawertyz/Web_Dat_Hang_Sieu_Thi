# Use Cases – LYN Mart v2

## UC-01 Đặt hàng

- **Actor chính:** Khách hàng (ACT-02). **Phụ:** Email SMTP.
- **Tiền điều kiện:** đã đăng nhập, giỏ có sản phẩm còn hàng.
- **Luồng chính:** 1) Khách mở Thanh toán, hệ thống điền họ tên/SĐT (khóa)/địa chỉ hồ sơ. 2) Hệ thống tải khuyến mãi khả dụng, tự chọn mã tốt nhất. 3) Khách nhập địa chỉ, chọn khung giờ, phương thức. 4) Khách bấm Đặt hàng (kèm Idempotency-Key). 5) Worker kiểm tra dữ liệu, tính tiền, chạy batch: cập nhật hồ sơ, tạo địa chỉ, đơn, trừ kho, dòng đơn, trừ lượt mã, thanh toán, lịch sử, cờ kho, thông báo. 6) Trả đơn; gửi email (COD).
- **Thay thế:** 3a QR → đơn "Chờ thanh toán QR", hiển thị mã VietQR và đếm ngược (UC-03).
- **Ngoại lệ:** 5a sản phẩm không đủ → 400 nêu tên sản phẩm; 5b tồn kho bị người khác lấy giữa chừng → 409, không ghi gì; 5c mã hết lượt giữa chừng → 409; 4a bấm hai lần → cùng một đơn.
- **Hậu điều kiện:** đơn + tồn kho + lịch sử nhất quán; thất bại thì DB không đổi.
- **BR:** BR-ORD-01..03, 07; BR-PRM-*. **FR:** FR-ORD-01.

## UC-02 Hủy đơn

- **Actor:** Khách (đơn của mình, trạng thái Chờ xác nhận/Chờ thanh toán QR) hoặc Admin (mọi trạng thái chưa kết thúc).
- **Luồng chính:** nhập lý do → batch: đổi trạng thái (token) → hoàn kho nếu cờ cho phép → cập nhật thanh toán QR → thông báo → email.
- **Ngoại lệ:** trạng thái không cho hủy → 400; trạng thái vừa đổi → 409; gọi lặp → chỉ hoàn kho một lần.

## UC-03 Thanh toán QR

- **Luồng chính:** khách quét VietQR (nội dung `LYNxxxxxx`) → ngân hàng/SePay gọi webhook → Worker kiểm tra secret, mã đơn, số tiền, mã giao dịch → đánh dấu đã thanh toán + "Đã xác nhận" → trang thanh toán (đang hỏi `payment-status` định kỳ) báo thành công.
- **Thay thế:** admin kiểm tra sao kê và bấm xác nhận thủ công.
- **Ngoại lệ:** quá hạn → hủy và hoàn kho (khi đọc đơn hoặc cron); số tiền thiếu → 400; webhook lặp → "đã xác nhận trước đó".

## UC-04 Đặt lại mật khẩu

1. Nhập SĐT, bấm Gửi mã → luôn trả cùng một thông báo. 2) Nếu SĐT có email: tạo mã 6 số (lưu SHA-256), gửi email, giới hạn 5 mã/giờ. 3) Nhập mã + mật khẩu mới → kiểm tra hạn, số lần thử (≤5) → đổi mật khẩu, đánh dấu mã đã dùng, xóa đếm đăng nhập sai.

## UC-05 Quản lý trạng thái đơn (Admin)

Chọn đơn → hệ thống hiển thị thông tin, dòng hàng, **chỉ các trạng thái kế tiếp hợp lệ**, lịch sử → chọn trạng thái → xác nhận → batch đổi trạng thái + ghi nhận thanh toán theo BR-ORD-06 + thông báo → email. Nhân viên: nút bị vô hiệu, API trả 403.

## UC-06 Khóa/mở khóa khách (Admin)

Nhập lý do bắt buộc → lưu AdminCustomerStatus → email cho khách → mọi yêu cầu tiếp theo của khách trả 401 kèm lý do, trang khách tự đăng xuất (kiểm tra 15 giây/lần).

```mermaid
flowchart LR
  K[Khách hàng] --> UC1(Đặt hàng) & UC2(Hủy đơn) & UC3(Thanh toán QR) & UC4(Đặt lại mật khẩu)
  A[Quản trị viên] --> UC5(Quản lý trạng thái đơn) & UC6(Khóa khách) & UC2
  NV[Nhân viên] --> V(Xem dữ liệu)
  NH[Ngân hàng / SePay] --> UC3
  CR[Cron] --> UC3
```
