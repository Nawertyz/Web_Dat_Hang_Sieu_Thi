# Kết quả kiểm tra · Web đặt hàng siêu thị

**Web đặt hàng siêu thị · 15/12/2026 · qa/cloudflare-readiness**

[Nguồn master](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/commit/b21b1198f8d56851c7c18977aa32c64409480203) `b21b1198f8d56851c7c18977aa32c64409480203`
[Mã được kiểm tra](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/commit/208e3d8b40579ad3530dacf7b72057a5df377b7f) `208e3d8b40579ad3530dacf7b72057a5df377b7f`

Chưa xác minh CI cho bản này.

Linux x64. Công cụ áp dụng theo dự án gồm Node 24.24.0, Python 3.12.16, .NET 8, PostgreSQL 17.12 và Miniflare 5.20261208.1. Mẫu riêng, không truy cập dữ liệu production.

4 nhóm kiểm tra có mã, 3 PASS, 0 FAIL, 1 BLOCKED. Tỷ lệ đạt trong nhóm đã chạy 100.0%. Tỷ lệ thực thi nhóm 75.0%. Không dùng các tỷ lệ này để suy ra độ bao phủ hệ thống.

## Chiến lược

Cần .NET SDK 8 và SQL Server thử nghiệm. Đặt ConnectionStrings__DefaultConnection, Jwt__Key (khóa ngẫu nhiên ít nhất 32 byte) và EmailSettings__WebhookSecret bằng cấu hình riêng. Cấu hình EmailSettings__FromEmail, EmailSettings__SmtpUser, EmailSettings__SmtpPass, EmailSettings__VietQrAccountName và EmailSettings__VietQrAccountNo trước khi dùng email và QR. Không dùng lại giá trị lịch sử.

Chạy `dotnet build APIBTL.csproj` và `dotnet run --project APIBTL.csproj`. Không chạy file FULL_DATA lên database hiện hữu.

Ưu tiên các ca trong [ma trận](TRACEABILITY_MATRIX.md). Chặn phát hành nếu còn ca bắt buộc chưa đạt hoặc thiếu bằng chứng thực tế. Chưa có mutation score hay phép đo p95 production. Coverage chỉ áp dụng khi log có ghi.

## Trích log đã lọc

```text
APIBTL -> Web_Dat_Hang_Sieu_Thi/bin/Debug/net8.0/APIBTL.dll

Build succeeded.
    0 Warning(s)
    0 Error(s)

Time Elapsed 00:00:04.93
Unhandled exception. System.InvalidOperationException: Configure Jwt__Key with at least 32 bytes.
bank-transfer 401
sepay 401
```

Các giá trị đã đưa lên Git phải được rà soát, thay mới nếu đã sử dụng. Lịch sử và nhánh gốc vẫn còn giá trị cũ. Cần chuyển cách lưu mật khẩu có kiểm soát, kiểm tra đăng nhập, quyền, SQL Server và thanh toán trước khi triển khai.
