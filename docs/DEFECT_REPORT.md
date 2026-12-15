# Phát hiện · Web đặt hàng siêu thị

**D1 · Critical**

Cấu hình nhạy cảm từng nằm trong Git. Bản sửa chỉ áp dụng trên nhánh QA. Chưa xác minh việc thu hồi.

Bỏ khóa mặc định, bỏ phương án dùng mật khẩu dự phòng cho tài khoản quản trị. Dùng một khóa JWT cho phát hành và kiểm tra. Webhook thiếu cấu hình trả 401. Nullable annotations giảm 73 cảnh báo CS8632 về 0.

Các giá trị đã đưa lên Git phải được rà soát, thay mới nếu đã sử dụng. Lịch sử và nhánh gốc vẫn còn giá trị cũ. Cần chuyển cách lưu mật khẩu có kiểm soát, kiểm tra đăng nhập, quyền, SQL Server và thanh toán trước khi triển khai.

[Phạm vi thay đổi](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/compare/b21b1198f8d56851c7c18977aa32c64409480203...208e3d8b40579ad3530dacf7b72057a5df377b7f) · [Kiểm tra lại](TEST_REPORT.md)
