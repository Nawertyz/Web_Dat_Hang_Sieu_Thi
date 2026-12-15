# Đánh giá chuyển đổi · Web đặt hàng siêu thị

**Web đặt hàng siêu thị · 15/12/2026 · qa/cloudflare-readiness**

[Nguồn master](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/commit/b21b1198f8d56851c7c18977aa32c64409480203) `b21b1198f8d56851c7c18977aa32c64409480203`
[Mã được kiểm tra](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/commit/208e3d8b40579ad3530dacf7b72057a5df377b7f) `208e3d8b40579ad3530dacf7b72057a5df377b7f`

Chưa xác minh CI cho bản này.

## Kiến trúc

ASP.NET Core 8, EF Core, SQL Server, JWT và wwwroot. Đăng nhập và thanh toán qua StoreController. Email và QR cần cấu hình bên ngoài.

## Phạm vi thử nghiệm

18 bảng trong SQL nguồn. SQL Server, EF Core, SMTP và JWT phải được kiểm tra riêng trước khi thay backend. Chưa tạo D1 cho repo này. Không xuất bộ SQL chứa dữ liệu mẫu sang dịch vụ công khai.

Cần .NET SDK 8 và SQL Server thử nghiệm. Đặt ConnectionStrings__DefaultConnection, Jwt__Key (khóa ngẫu nhiên ít nhất 32 byte) và EmailSettings__WebhookSecret bằng cấu hình riêng. Cấu hình EmailSettings__FromEmail, EmailSettings__SmtpUser, EmailSettings__SmtpPass, EmailSettings__VietQrAccountName và EmailSettings__VietQrAccountNo trước khi dùng email và QR. Không dùng lại giá trị lịch sử.

Chạy `dotnet build APIBTL.csproj` và `dotnet run --project APIBTL.csproj`. Không chạy file FULL_DATA lên database hiện hữu.

## Điều kiện còn thiếu

Các giá trị đã đưa lên Git phải được rà soát, thay mới nếu đã sử dụng. Lịch sử và nhánh gốc vẫn còn giá trị cũ. Cần chuyển cách lưu mật khẩu có kiểm soát, kiểm tra đăng nhập, quyền, SQL Server và thanh toán trước khi triển khai.

Chưa chuyển production. Xem [đối soát](DATA_RECONCILIATION.md) và [phục hồi](ROLLBACK_GUIDE.md).
