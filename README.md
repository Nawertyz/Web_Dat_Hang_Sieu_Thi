# LYN Mart · Website đặt hàng siêu thị

Khách hàng có thể tìm sản phẩm, quản lý giỏ hàng, đặt mua và theo dõi đơn trên trình duyệt. Cùng một ứng dụng ASP.NET Core phục vụ giao diện và API.

## Cài đặt trên Windows

Trên GitHub, mở thư mục gốc của dự án ở nhánh đang xem, chọn **Code → Download ZIP** rồi giải nén. Nếu đã có mã nguồn, bạn có thể bỏ qua bước này.

Cần .NET 8 SDK, SQL Server và công cụ chạy SQL như SQL Server Management Studio. Mở PowerShell tại thư mục chứa `APIBTL.csproj`.

### 1. Chuẩn bị cơ sở dữ liệu

- **Đã có dữ liệu** — Dùng bản sao thử nghiệm tương thích và chuyển sang bước cấu hình. Không chạy lại tập lệnh khởi tạo.
- **Cài lần đầu** — Dùng một SQL Server riêng cho thử nghiệm. Kiểm tra không có database tên `QuanLySieuThiOnline` rồi mở `QuanLySieuThiOnline_FULL_DATA.sql` trong SQL Server Management Studio. Kiểm tra lại máy chủ đích trước khi chọn **Execute**.

> **Cảnh báo mất dữ liệu.** Tập lệnh FULL_DATA sẽ ngắt các kết nối và xóa database cùng tên nếu đã tồn tại. Không chạy trên máy chủ đang phục vụ người dùng.

### 2. Cấu hình và chạy

Ví dụ dưới đây dùng SQL Server mặc định trên máy cá nhân và xác thực Windows. Thay `Server=localhost` nếu bạn dùng một instance khác.

```powershell
dotnet restore APIBTL.csproj
$env:ConnectionStrings__DefaultConnection = "Server=localhost;Database=QuanLySieuThiOnline;Integrated Security=True;TrustServerCertificate=True"
$key = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($key)
$rng.Dispose()
$env:Jwt__Key = [Convert]::ToBase64String($key)
dotnet run --project APIBTL.csproj --launch-profile https
```

Mở [trang chủ cục bộ](https://localhost:5771/index.html). Nếu trình duyệt chưa tin cậy chứng chỉ phát triển, chạy `dotnet dev-certs https --trust` trên máy phát triển rồi mở lại trang.

Khóa JWT trên chỉ tồn tại trong phiên PowerShell. Nếu tạo khóa mới, người dùng cần đăng nhập lại. Với môi trường dùng chung, cấp khóa ổn định từ kho bí mật. Không lưu khóa trong mã nguồn.

### 3. Cấu hình dịch vụ nếu sử dụng

| Chức năng | Biến môi trường |
| --- | --- |
| Gửi email | `EmailSettings__FromEmail`, `EmailSettings__SmtpHost`, `EmailSettings__SmtpPort`, `EmailSettings__SmtpUser`, `EmailSettings__SmtpPass` |
| Hiển thị VietQR | `EmailSettings__VietQrBankId`, `EmailSettings__VietQrAccountNo`, `EmailSettings__VietQrAccountName` |
| Nhận thông báo chuyển khoản | `EmailSettings__WebhookSecret` |

Khởi động lại ứng dụng sau khi đổi cấu hình. Nếu chưa cấu hình khóa webhook, máy chủ sẽ từ chối xác nhận từ bên ngoài.

## Cách đặt hàng

1. Chọn **Đăng nhập** hoặc mở [đăng ký](https://localhost:5771/register.html) để tạo tài khoản thử nghiệm.
2. Tìm sản phẩm, mở chi tiết, chọn số lượng và thêm vào giỏ.
3. Mở [giỏ hàng](https://localhost:5771/cart.html), kiểm tra sản phẩm rồi chuyển sang thanh toán.
4. Nhập thông tin giao hàng, chọn phương thức thanh toán và xác nhận đơn. Dùng dữ liệu thử nghiệm, tránh chuyển tiền thật khi chạy thử.
5. Mở **Theo dõi đơn hàng** để kiểm tra trạng thái và chi tiết đơn.

## Cách hệ thống hoạt động

Trình duyệt tải các trang từ `wwwroot`. Mã JavaScript gọi API cùng địa chỉ dưới `/api/store`. Backend kiểm tra yêu cầu và truy cập SQL Server qua Entity Framework Core cùng các truy vấn SQL. JWT được cấp sau khi đăng nhập. Trạng thái thanh toán được xử lý ở máy chủ.

Nếu trang mở được nhưng không có sản phẩm, kiểm tra tên SQL Server, database và quyền đọc của tài khoản chạy ứng dụng. Nếu ứng dụng dừng ngay khi khởi động, kiểm tra `Jwt__Key` trong chính cửa sổ PowerShell đang dùng.
