# Cấu hình, triển khai Cloudflare và rollback – LYN Mart v2

## 1. Tài nguyên

| Tài nguyên                      | Tên / ID                                           | Ghi chú                                                                         |
| ------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------- |
| Worker                          | `lynmart-web`                                      | `wrangler.jsonc`; URL dự kiến `https://lynmart.pages.dev` |
| Static Assets                   | thư mục `wwwroot/`                                 | `run_worker_first: ["/api/*"]`, trang không tồn tại → 404                       |
| D1                              | `lynmart` – `26584c30-d84a-49db-a251-63dfa050ff9e` | binding `DB`, duy nhất cho production; **đã tạo và nạp dữ liệu 2026-12-16**     |
| Cron                            | `*/5 * * * *`                                      | hủy đơn QR quá hạn                                                              |
| Tài nguyên khác trong tài khoản | Worker `ai`, `m`; D1 `naw-store-qa-20261215`       | không thuộc dự án này, không bị thay đổi                                        |

## 2. Biến môi trường

| Tên                                                             | Loại       | Bắt buộc       | Mô tả                                                   |
| --------------------------------------------------------------- | ---------- | -------------- | ------------------------------------------------------- |
| JWT_SECRET                                                      | secret     | có             | ≥ 32 ký tự ngẫu nhiên                                   |
| WEBHOOK_SECRET                                                  | secret     | có cho webhook | khớp cấu hình SePay (`Apikey …`)                        |
| SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / MAIL_FROM_EMAIL | secret/var | tùy chọn       | Gmail: `smtp.gmail.com`, 587, mật khẩu ứng dụng **mới** |
| PASSWORD_ITERATIONS                                             | var        | không          | mặc định 20000 (10.000–100.000)                         |
| QR_PAYMENT_TTL_MINUTES                                          | var        | không          | mặc định 1 (như bản cũ); đề xuất 10                     |
| VIETQR_BANK_ID / ACCOUNT_NO / ACCOUNT_NAME / BANK_NAME          | var        | có cho QR      | thông tin nhận tiền công khai                           |
| PUBLIC_BASE_URL                                                 | var        | không          | URL ảnh trong email                                     |

Local: `.dev.vars` (không commit), mẫu `.dev.vars.example`.

## 3. Hạn mức Cloudflare Free (kiểm tra 2026-12-16, developers.cloudflare.com)

| Dịch vụ          | Giới hạn Free                           | Ước tính sử dụng                                                      | Rủi ro                     | Giảm thiểu                                       |
| ---------------- | --------------------------------------- | --------------------------------------------------------------------- | -------------------------- | ------------------------------------------------ |
| Workers requests | 100.000/ngày                            | mỗi lượt xem trang 3–6 lời gọi API; file tĩnh không tính              | Thấp ở quy mô cửa hàng nhỏ | cache phía trình duyệt cho tĩnh                  |
| Workers CPU      | 10 ms/yêu cầu                           | PBKDF2 20.000 vòng là phần nặng nhất (đăng nhập/đăng ký/đổi mật khẩu) | Trung bình                 | số vòng cấu hình được; đo trên remote sau deploy |
| D1 lưu trữ       | 5 GB                                    | < 1 MB dữ liệu hiện tại                                               | Thấp                       |                                                  |
| D1 đọc/ghi       | 5 triệu dòng đọc, 100.000 dòng ghi/ngày | trang danh sách sản phẩm đọc ~71 dòng                                 | Thấp                       | index đã có                                      |
| Cron             | có trong Free                           | 288 lần/ngày                                                          | Thấp                       |                                                  |

Không bật dịch vụ trả phí; không đăng ký billing.

## 4. Triển khai

Bằng Wrangler (khuyến nghị, cần API token có quyền Workers Scripts:Edit, D1:Edit):

```bash
npm ci && npm test
npx wrangler d1 migrations apply lynmart --remote
openssl rand -hex 32 | npx wrangler secret put JWT_SECRET
npx wrangler secret put WEBHOOK_SECRET
npx wrangler deploy
curl -fsS https://<worker-url>/api/health
npm run test:e2e -- https://<worker-url>
```

Không dùng được Wrangler (chỉ có kết nối Cloudflare qua OAuth): `scripts/deploy/assets.py manifest` → tạo upload session qua API → `assets.py upload` → upload script bundle (`wrangler deploy --dry-run --outdir dist`) kèm `assets.jwt`. Bước upload cần truy cập `api.cloudflare.com` từ máy chạy lệnh.

Webhook SePay: đổi URL thành `https://<worker-url>/api/store/payments/webhook/sepay`, API key = `WEBHOOK_SECRET`.

## 5. Rollback

| Thành phần    | Cách rollback                                                                                                                                                                         | Kiểm tra                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Code Worker   | Dashboard → Worker → Deployments → Rollback, hoặc `wrangler rollback`                                                                                                                 | `/api/health`           |
| Database      | D1 Time Travel: `wrangler d1 time-travel restore lynmart --timestamp <ISO>` (giữ 7 ngày trên Free)                                                                                    | đối soát số dòng        |
| Schema        | migration mới đảo ngược (không sửa migration đã chạy)                                                                                                                                 | test                    |
| Toàn hệ thống | Trong giai đoạn song song, trỏ URL về hệ thống .NET cũ; đơn phát sinh trên D1 phải được export (`wrangler d1 export lynmart --remote --output backup.sql`) và nhập tay vào SQL Server | đối chiếu đơn theo ngày |

Trigger rollback: lỗi 5xx > 1% trong 15 phút, sai số tiền/tồn kho, không đăng nhập được. Người quyết định: chủ dự án.

## 6. Trạng thái hiện tại

| Hạng mục                                       | Trạng thái                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| D1 remote tạo + migration + dữ liệu + đối soát | Done                                                                                                  |
| Upload static assets                           | BLOCKED – `api.cloudflare.com` bị chặn từ môi trường build (proxy 403); đã đề nghị chủ dự án cho phép |
| Upload Worker + secret                         | Chờ bước trên (làm cùng lúc để không phát hành bản thiếu giao diện)                                   |
| Smoke/E2E trên URL thật                        | NOT RUN                                                                                               |
| Push GitHub                                    | BLOCKED – GitHub App chưa được cấp quyền repo này                                                     |
