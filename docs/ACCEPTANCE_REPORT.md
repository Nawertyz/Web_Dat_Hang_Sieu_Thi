# Nghiệm thu kỹ thuật · Web đặt hàng siêu thị

**REJECTED — chưa đủ điều kiện phát hành.** Không có release SHA hoặc phê duyệt chuyển production.

**Web đặt hàng siêu thị · 15/12/2026 · qa/cloudflare-readiness**

[Nguồn master](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/commit/b21b1198f8d56851c7c18977aa32c64409480203) `b21b1198f8d56851c7c18977aa32c64409480203`
[Mã được kiểm tra](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/commit/208e3d8b40579ad3530dacf7b72057a5df377b7f) `208e3d8b40579ad3530dacf7b72057a5df377b7f`

Chưa xác minh CI cho bản này.

## Hiện trạng và thay đổi

ASP.NET Core 8, EF Core, SQL Server, JWT và wwwroot. Đăng nhập và thanh toán qua StoreController. Email và QR cần cấu hình bên ngoài.

Bỏ khóa mặc định, bỏ phương án dùng mật khẩu dự phòng cho tài khoản quản trị. Dùng một khóa JWT cho phát hành và kiểm tra. Webhook thiếu cấu hình trả 401. Nullable annotations giảm 73 cảnh báo CS8632 về 0.

[Danh sách diff theo tệp](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/compare/b21b1198f8d56851c7c18977aa32c64409480203...208e3d8b40579ad3530dacf7b72057a5df377b7f)

- `Program.cs`
- `Services/JwtTokenService.cs`
- `Services/EmailSettings.cs`
- `Controllers/StoreController.cs`
- `appsettings.json`
- `APIBTL.csproj`
- `.gitignore`

## Kiểm tra và dữ liệu

4 nhóm kiểm tra có mã, 3 PASS, 0 FAIL, 1 BLOCKED. Tỷ lệ đạt trong nhóm đã chạy 100.0%. Tỷ lệ thực thi nhóm 75.0%. Không dùng các tỷ lệ này để suy ra độ bao phủ hệ thống.

| Phạm vi | Kết quả | Trạng thái |
| --- | --- | --- |
| Build | 0 lỗi, 0 cảnh báo | PASS |
| JWT | InvalidOperationException | PASS |
| Webhook | Cả hai 401 | PASS |
| Mua hàng | Chưa kết nối SQL Server | BLOCKED |

Cấu hình nhạy cảm từng nằm trong Git. Bản sửa chỉ áp dụng trên nhánh QA. Chưa xác minh việc thu hồi.

Các giá trị đã đưa lên Git phải được rà soát, thay mới nếu đã sử dụng. Lịch sử và nhánh gốc vẫn còn giá trị cũ. Cần chuyển cách lưu mật khẩu có kiểm soát, kiểm tra đăng nhập, quyền, SQL Server và thanh toán trước khi triển khai.

Không có kết luận an toàn toàn hệ thống hoặc hiệu năng production. Không ngừng dịch vụ cũ.

[Kiểm thử](TEST_REPORT.md) · [Truy vết](TRACEABILITY_MATRIX.md) · [Lỗi](DEFECT_REPORT.md) · [Migration](MIGRATION_REPORT.md) · [Đối soát](DATA_RECONCILIATION.md) · [Rollback](ROLLBACK_GUIDE.md)
