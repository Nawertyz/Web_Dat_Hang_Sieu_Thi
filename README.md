# Web đặt hàng siêu thị

ASP.NET Core 8, EF Core, SQL Server, JWT và wwwroot. Đăng nhập và thanh toán qua StoreController. Email và QR cần cấu hình bên ngoài.

## Kiểm tra kỹ thuật

Cần .NET SDK 8 và SQL Server thử nghiệm. Đặt ConnectionStrings__DefaultConnection, Jwt__Key (khóa ngẫu nhiên ít nhất 32 byte) và EmailSettings__WebhookSecret bằng cấu hình riêng. Cấu hình EmailSettings__FromEmail, EmailSettings__SmtpUser, EmailSettings__SmtpPass, EmailSettings__VietQrAccountName và EmailSettings__VietQrAccountNo trước khi dùng email và QR. Không dùng lại giá trị lịch sử.

Chạy `dotnet build APIBTL.csproj` và `dotnet run --project APIBTL.csproj`. Không chạy file FULL_DATA lên database hiện hữu.

Các giá trị đã đưa lên Git phải được rà soát, thay mới nếu đã sử dụng. Lịch sử và nhánh gốc vẫn còn giá trị cũ. Cần chuyển cách lưu mật khẩu có kiểm soát, kiểm tra đăng nhập, quyền, SQL Server và thanh toán trước khi triển khai.

[Hồ sơ nghiệm thu](docs/ACCEPTANCE_REPORT.md) · [Chuyển đổi](docs/MIGRATION_REPORT.md)
