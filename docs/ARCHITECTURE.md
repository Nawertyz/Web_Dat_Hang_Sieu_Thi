# Kiến trúc – LYN Mart v2

## As-Is (v1)

```mermaid
flowchart LR
  B[Trình duyệt] --> K[ASP.NET Core 8 trên Windows/IIS]
  K -->|EF Core + SQL thô| S[(SQL Server QuanLySieuThiOnline)]
  K -->|SMTP| G[Gmail]
  K -->|redirect ảnh| V[img.vietqr.io]
  SP[SePay] -->|webhook| K
```

Điểm yếu: cần máy chủ Windows + SQL Server; bảng phụ tạo lúc chạy (`EnsureSupportTablesAsync` trên mỗi request); tin số điện thoại trong URL; secret trong `appsettings.json`.

## To-Be (v2)

```mermaid
flowchart LR
  B[Trình duyệt] --> E{Cloudflare edge}
  E -->|/api/*| W[Worker lynmart-web<br/>Hono + TypeScript]
  E -->|file tĩnh| A[Static Assets wwwroot]
  W --> D[(D1 lynmart<br/>nguồn dữ liệu duy nhất)]
  W -->|TCP socket SMTP| G[Gmail / SMTP]
  W -->|302| V[img.vietqr.io]
  SP[SePay / ngân hàng] -->|webhook + secret| W
  C[Cron */5] --> W
```

### Thành phần

| Module                                   | Trách nhiệm                                                                                                     |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`                           | Định tuyến, header bảo mật cho API, xử lý lỗi thống nhất, cron                                                  |
| `src/lib/auth.ts`                        | Đọc JWT, kiểm tra tài khoản còn tồn tại và không bị khóa, kiểm tra sở hữu `{phone}`, phân quyền admin/nhân viên |
| `src/lib/jwt.ts`, `crypto.ts`            | HS256, PBKDF2, mã ngẫu nhiên, so sánh thời gian hằng                                                            |
| `src/lib/money.ts`, `time.ts`, `text.ts` | Tiền 1/100 đồng, giờ Việt Nam, các hàm chuẩn hóa giữ nguyên hành vi bản .NET                                    |
| `src/services/orders.ts`                 | Tạo đơn, hủy, hết hạn QR, xác nhận thanh toán, đổi trạng thái (state machine), DTO đơn                          |
| `src/services/promotions.ts`             | Điều kiện và chọn mã khuyến mãi                                                                                 |
| `src/services/email.ts`                  | Mẫu email, gửi SMTP, hộp thư đi                                                                                 |
| `src/routes/store.ts`, `admin.ts`        | HTTP API (giữ đường dẫn và JSON của bản cũ)                                                                     |

### Trust boundaries

1. Internet → Worker: mọi input được kiểm tra kiểu/độ dài; JSON > 64 KB bị từ chối.
2. Token → quyền: vai trò và mã khách/nhân viên chỉ lấy từ JWT đã xác minh; trạng thái khóa đọc lại từ D1.
3. Webhook → thanh toán: so sánh secret thời gian hằng, thiếu secret thì từ chối (fail closed).
4. Worker → D1: chỉ prepared statements với tham số; không ghép chuỗi từ input.

## Tính nguyên tử khi không có transaction tương tác (ADR-003)

```mermaid
sequenceDiagram
  participant K as Khách
  participant W as Worker
  participant D as D1
  K->>W: POST /orders (Idempotency-Key)
  W->>D: SELECT sản phẩm, khuyến mãi (kiểm tra sơ bộ)
  W->>D: batch [UPDATE KhachHang, INSERT DiaChi, INSERT DonHang(OrderKey), UPDATE SanPham SoLuongTon-n ..., INSERT ChiTiet ..., UPDATE KhuyenMai SoLuong-1, INSERT ThanhToan, INSERT LichSu, INSERT OrderInventoryStatus, INSERT ThongBao]
  alt vi phạm CHECK SoLuongTon>=0 hoặc SoLuong>=0
    D-->>W: lỗi, toàn bộ batch rollback
    W-->>K: 409 tồn kho/mã vừa thay đổi
  else
    D-->>W: OK
    W-->>K: OrderDto
  end
```

Hủy/hết hạn/xác nhận/đổi trạng thái: câu UPDATE đầu tiên đặt `CapNhatToken` ngẫu nhiên và chỉ đổi khi trạng thái hiện tại hợp lệ; các lệnh sau trong batch có điều kiện `EXISTS (… CapNhatToken = ?)`. Hai yêu cầu đồng thời: D1 chạy tuần tự từng batch, yêu cầu thứ hai không khớp trạng thái nên không hoàn kho lần nữa.

## Trạng thái đơn hàng

```mermaid
stateDiagram-v2
  [*] --> ChoXacNhan: đặt COD/CK
  [*] --> ChoThanhToanQR: đặt QR
  ChoThanhToanQR --> DaXacNhan: webhook / admin xác nhận
  ChoThanhToanQR --> DaHuy: khách hủy / quá hạn
  ChoXacNhan --> DaXacNhan
  ChoXacNhan --> DangChuanBi
  ChoXacNhan --> DangGiao
  ChoXacNhan --> DaGiao
  DaXacNhan --> DangChuanBi --> DangGiao --> DaGiao
  DaXacNhan --> DangGiao
  DaXacNhan --> DaGiao
  DangChuanBi --> DaGiao
  ChoXacNhan --> DaHuy
  DaXacNhan --> DaHuy
  DangChuanBi --> DaHuy
  DangGiao --> DaHuy
  DaGiao --> [*]
  DaHuy --> [*]
```

## ADR

| ADR     | Quyết định                                                      | Phương án đã cân nhắc                          | Lý do                                                                                         |
| ------- | --------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ADR-001 | Viết lại backend .NET thành Worker TypeScript, giữ hợp đồng API | Chạy .NET trên Render/VM; Worker proxy về .NET | Workers không chạy .NET; proxy vẫn cần SQL Server và máy chủ → trái mục tiêu một hạ tầng Free |
| ADR-002 | SQL Server → D1                                                 | Postgres/SQL Server có quản lý                 | Dữ liệu nhỏ (< 1 MB), truy vấn đơn giản, D1 đáp ứng ràng buộc/trigger/view cần thiết          |
| ADR-003 | Batch + CHECK + token thay cho transaction                      | Durable Object làm khóa                        | Đủ an toàn và đã kiểm chứng bằng test đồng thời; DO thêm độ phức tạp không cần                |
| ADR-004 | Tiền INTEGER 1/100 đồng                                         | REAL; TEXT decimal                             | Không sai số, giữ nguyên DECIMAL(x,2)                                                         |
| ADR-005 | PBKDF2 20.000 vòng                                              | bcrypt/argon2 (WASM)                           | Web Crypto gốc, vừa 10 ms CPU Free; số vòng lưu theo hash, nâng được                          |
| ADR-006 | Giữ giao diện HTML/JS hiện có, nâng cấp design token            | Viết lại bằng framework                        | Giữ hành vi, rủi ro thấp, không cần bước build                                                |
| ADR-007 | Email qua SMTP socket, lưu hộp thư đi khi lỗi                   | Dịch vụ email trả phí                          | Giữ Gmail SMTP như bản cũ, chi phí 0                                                          |
