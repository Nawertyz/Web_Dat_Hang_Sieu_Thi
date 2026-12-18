# Migration Plan & Report – ASP.NET Core + SQL Server → Cloudflare Workers + D1

## 1. Đánh giá tương thích

| Thành phần     | Hiện tại                        | Đích                       | Tương thích          | Thay đổi                             | Rủi ro     | Bằng chứng                                  |
| -------------- | ------------------------------- | -------------------------- | -------------------- | ------------------------------------ | ---------- | ------------------------------------------- |
| Frontend tĩnh  | wwwroot qua ASP.NET StaticFiles | Workers Static Assets      | Compatible           | Sửa nhận diện trang admin (URL sạch) | Thấp       | E2E 6/6                                     |
| API            | ASP.NET Core 8 MVC              | Worker TypeScript (Hono)   | Replacement Required | Viết lại 2.700 dòng C#               | Trung bình | 55 test                                     |
| Database       | SQL Server                      | D1                         | Migration Required   | Kiểu dữ liệu, trigger, batch         | Trung bình | Đối soát 19/19                              |
| Transaction EF | `BeginTransaction`              | D1 batch                   | Refactor Required    | CHECK + CapNhatToken                 | Trung bình | TC-ORD-006/010                              |
| Auth           | JWT .NET, mật khẩu rõ           | JWT Web Crypto, PBKDF2     | Refactor Required    | Băm khi migration                    | Thấp       | TC-AUTH-001, đối soát mật khẩu              |
| Email          | System.Net.Mail SMTP            | worker-mailer (TCP socket) | Refactor Required    | Ảnh nhúng thay bằng URL ảnh          | Trung bình | Mẫu email test qua outbox; gửi thật NOT RUN |
| Lưu email lỗi  | thư mục App_Data                | bảng EmailOutbox           | Replacement          |                                      | Thấp       | TC-AUTH-010                                 |
| Webhook SePay  | ASP.NET                         | Worker                     | Compatible           | Chống lặp theo mã giao dịch          | Thấp       | TC-PAY-003                                  |
| Hết hạn QR     | khi đọc                         | khi đọc + Cron 5 phút      | Compatible           |                                      | Thấp       | TC-PAY-006                                  |

Supabase/Netlify/Render: không dùng trong dự án này.

## 2. Thực hiện

| Bước                                                                                         | Trạng thái            | Ghi chú                                                                                                   |
| -------------------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------- |
| Baseline mã nguồn (zip sha256 `8611b02b…`), commit local `b60160c`                           | Done                  |                                                                                                           |
| Build .NET baseline                                                                          | BLOCKED               | NuGet bị chặn trong môi trường (`api.nuget.org` 403)                                                      |
| Schema D1 `0001_initial_schema.sql`                                                          | Done                  | local + remote                                                                                            |
| Pipeline `legacy-sql-to-json` → `json-to-d1 --dry-run` → `json-to-d1` → import → `reconcile` | Done                  | dữ liệu script                                                                                            |
| Export SQL Server production thật                                                            | BLOCKED               | không có quyền truy cập database thật; script `export-sqlserver.sql` sẵn sàng                             |
| Backup                                                                                       | Done (dữ liệu script) | JSON export + SQL import lưu riêng tư, không commit (chứa băm mật khẩu)                                   |
| Tạo D1 remote `lynmart` + import + đối soát                                                  | Done                  | 2026-12-16                                                                                                |
| Deploy Worker + static assets                                                                | BLOCKED một phần      | upload static assets cần truy cập `api.cloudflare.com` từ môi trường build; đã đề nghị chủ dự án cho phép |
| Cấu hình secret `JWT_SECRET`, `WEBHOOK_SECRET`, SMTP                                         | Chuẩn bị              | JWT/WEBHOOK được tạo ngẫu nhiên khi deploy; SMTP cần mật khẩu ứng dụng Gmail mới từ chủ dự án             |
| Cập nhật webhook SePay sang URL mới                                                          | BLOCKED               | cần tài khoản SePay của chủ dự án                                                                         |
| Cutover, tắt SQL Server/IIS                                                                  | Chưa thực hiện        | cần phê duyệt; hệ thống cũ không bị xóa                                                                   |

## 3. Chênh lệch hành vi có chủ đích (chi tiết: DEFECT_REPORT.md)

Endpoint dữ liệu khách cần token; khách không tự xác nhận QR; quên mật khẩu cần mã email; `expire-if-needed` không còn hủy sớm; trạng thái đơn theo sơ đồ; COD ghi đã thu khi giao; doanh thu bỏ đơn hủy; không còn mật khẩu admin mặc định; nhân viên không xem báo cáo qua API.

## 4. Kế hoạch cutover (khi được duyệt)

1. Đóng băng ghi trên hệ thống cũ (bảo trì) → export bằng `export-sqlserver.sql`.
2. Tạo D1 production mới rỗng (hoặc xóa dữ liệu demo đã nạp trong `lynmart`) → `wrangler d1 migrations apply lynmart --remote`.
3. `json-to-d1.mjs export.json import.sql` → `wrangler d1 execute lynmart --remote --file import.sql` → `reconcile.mjs` với dump remote: phải PASS.
4. Deploy Worker, đặt secret, smoke test, E2E trên URL thật.
5. Trỏ domain/URL webhook SePay sang Worker; giữ hệ thống cũ chỉ đọc ≥ 7 ngày.
6. Sau khi chủ dự án xác nhận: dừng IIS/SQL Server (không xóa backup).

## 5. Rollback

Xem DEPLOYMENT.md §5. Tóm tắt: dữ liệu phát sinh trên D1 sau cutover được export bằng `wrangler d1 export lynmart --remote` và nạp ngược bằng script (chiều D1 → SQL Server cần viết khi có nhu cầu, hiện **chưa có**), nên giai đoạn song song chỉ đọc là bắt buộc.
