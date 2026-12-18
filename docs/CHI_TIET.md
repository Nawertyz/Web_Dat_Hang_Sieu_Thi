# LYN Mart – Website đặt hàng siêu thị

[![CI](https://github.com/Nawertyz1405/Web_Dat_Hang_Sieu_Thi/actions/workflows/ci.yml/badge.svg)](https://github.com/Nawertyz1405/Web_Dat_Hang_Sieu_Thi/actions/workflows/ci.yml)
[![Deploy](https://github.com/Nawertyz1405/Web_Dat_Hang_Sieu_Thi/actions/workflows/deploy.yml/badge.svg)](https://github.com/Nawertyz1405/Web_Dat_Hang_Sieu_Thi/actions/workflows/deploy.yml)
[![Production check](https://github.com/Nawertyz1405/Web_Dat_Hang_Sieu_Thi/actions/workflows/prod-check.yml/badge.svg)](https://github.com/Nawertyz1405/Web_Dat_Hang_Sieu_Thi/actions/workflows/prod-check.yml)

Website bán hàng tạp hóa trực tuyến: khách xem sản phẩm, quản lý giỏ hàng, đặt hàng (COD hoặc chuyển khoản QR VietQR), theo dõi và hủy đơn; quản trị viên và nhân viên quản lý sản phẩm, đơn hàng, khách hàng, nhân viên và xem báo cáo doanh thu.

## Demo trực tuyến

**https://lynmart.pages.dev** — Cloudflare Workers + D1, gói Free, dữ liệu mẫu (71 sản phẩm, 17 tài khoản, 15 đơn).

| Vai trò    | Đăng nhập    | Mật khẩu | Trang                                |
| ---------- | ------------ | -------- | ------------------------------------ |
| Khách hàng | `0901111111` | `123456` | https://lynmart.pages.dev/login.html |
| Nhân viên  | `0901000003` | `123456` | https://lynmart.pages.dev/admin/     |
| Quản trị   | `admin`      | `123456` | https://lynmart.pages.dev/admin/     |

> **Thanh toán trên bản demo là giả lập** (`DEMO_MODE=1`): mã QR là ảnh "DEMO – Thanh toán giả lập – Không chuyển tiền thật", thông tin ngân hàng được che. Mật khẩu `123456` chỉ dùng cho dữ liệu mẫu công khai.

| Trang chủ (máy tính)                                          | Trang chủ đã đăng nhập (điện thoại)                                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| ![Trang chủ](evidence/production/2026-12-17/desktop-home.png) | <img src="evidence/production/2026-12-17/mobile-home-logged-in.png" width="260" alt="Trang chủ trên điện thoại"> |

## Kết quả kiểm thử (17/12/2026)

| Hạng mục                                                    | Kết quả                                                                       | Minh chứng                                        |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------- |
| Unit + tích hợp trên Worker thật và D1 local                | 55/55                                                                         | `npm test`, CI                                    |
| E2E trình duyệt (môi trường thử)                            | 6/6                                                                           | [docs/qa-20261217/e2e.json](qa-20261217/e2e.json) |
| Production, Chromium desktop + mobile, đăng nhập khách thật | 16/16 trang (gồm bước xác nhận đăng nhập), 0 lỗi console/server, 0 tràn ngang | [docs/evidence/production/](evidence/production/) |
| D1 production sau khi nạp mẫu                               | tồn kho âm = 0                                                                | workflow Deploy                                   |

Hồ sơ QA: [QA_PORTFOLIO.md](../QA_PORTFOLIO.md) · Nghiệm thu: [ACCEPTANCE_REPORT.md](../ACCEPTANCE_REPORT.md).
**Giới hạn:** cần thử SMTP, webhook SePay và chuyển dữ liệu SQL Server thật.

## Kiến trúc

Phiên bản 2 chạy hoàn toàn trên **Cloudflare Workers + D1** (gói Free). Backend ASP.NET Core + SQL Server cũ được giữ nguyên trong [`legacy-dotnet/`](../legacy-dotnet/) để đối chiếu và rollback cho tới khi chủ dự án duyệt chuyển đổi chính thức.

| Thành phần                       | Công nghệ                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------- |
| Giao diện khách + trang quản trị | HTML/CSS/JavaScript thuần trong `wwwroot/` (Workers Static Assets)                  |
| API                              | Cloudflare Worker, TypeScript, [Hono](https://hono.dev) – `src/`                    |
| Cơ sở dữ liệu                    | Cloudflare D1 (SQLite), một database chính thức `lynmart` – `migrations/`           |
| Xác thực                         | JWT HS256 (Web Crypto), mật khẩu PBKDF2-SHA256                                      |
| Email                            | SMTP qua TCP socket (`worker-mailer`); chưa cấu hình thì lưu vào bảng `EmailOutbox` |
| Kiểm thử                         | Vitest + `@cloudflare/vitest-plugin` (Worker thật + D1 local), Playwright (E2E)     |

## Hệ thống hoạt động thế nào

```
Trình duyệt ──► Cloudflare edge
                 ├─ /api/*  ──► Worker (src/index.ts)
                 │               ├─ routes/store.ts  (khách: sản phẩm, giỏ, đơn, thanh toán, tài khoản)
                 │               ├─ routes/admin.ts  (quản trị/nhân viên)
                 │               ├─ lib/auth.ts      (xác minh JWT, kiểm tra khóa tài khoản, quyền sở hữu)
                 │               └─ services/*.ts    (đơn hàng, khuyến mãi, email) ──► D1 "lynmart"
                 └─ còn lại ──► Static Assets (wwwroot/)
Cron */5 phút ──► hủy đơn QR quá hạn và hoàn kho
```

1. Trang HTML gọi API qua `wwwroot/js/api.js`, gửi kèm `Authorization: Bearer <token>`.
2. Worker xác minh token, đọc trạng thái khóa tài khoản từ D1 cho mỗi yêu cầu, kiểm tra tài nguyên thuộc về người gọi.
3. Mọi thao tác nhiều bước (đặt hàng, hủy, xác nhận thanh toán) chạy trong một `D1 batch` nguyên tử. Ràng buộc `CHECK (SoLuongTon >= 0)` chặn bán vượt tồn kho khi nhiều người đặt cùng lúc; mã `CapNhatToken` bảo đảm hoàn kho, thanh toán và thông báo chỉ chạy đúng một lần.
4. Lịch sử trạng thái đơn được trigger `TRG_DonHang_LichSu` ghi tự động.

Chi tiết: [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Cài đặt và chạy local

Yêu cầu: Node.js 22, npm 10.

```bash
npm ci
cp .dev.vars.example .dev.vars          # đặt JWT_SECRET (>= 32 ký tự)
npm run db:migrate:local                # tạo schema D1 local
npm run db:seed:local                   # dữ liệu demo (mật khẩu demo: 123456)
npm run dev                             # http://127.0.0.1:8787
```

Tài khoản demo giống bản trực tuyến: khách `0901111111`, nhân viên `0901000003`, quản trị `admin` — mật khẩu `123456`. Khách `0904444444` và `0909999999` đang bị khóa trong dữ liệu mẫu.

## Kiểm thử

```bash
npm run typecheck && npm run lint && npm run format:check
npm test                                  # 55 test unit + tích hợp trên Worker và D1 local
npx vitest run --coverage --coverage.provider=istanbul --coverage.include='src/**'
npm run test:e2e -- http://127.0.0.1:8787 # cần `npm run dev` và Google Chrome
node scripts/bench.mjs http://127.0.0.1:8787 30
```

Kết quả gần nhất: [docs/TEST_REPORT.md](TEST_REPORT.md).

## Cơ sở dữ liệu

Một database D1 chính thức (`lynmart`) cho production; local/test dùng D1 riêng. Schema nằm trong `migrations/` và chỉ thay đổi bằng migration mới:

```bash
npx wrangler d1 migrations create lynmart ten_thay_doi
npm run db:migrate:local
npm run db:migrate:remote                 # chỉ sau khi đã backup và kiểm thử
npx wrangler d1 execute lynmart --remote --command "SELECT COUNT(*) FROM DonHang"
```

Tiền lưu bằng số nguyên **1/100 đồng**, thời điểm lưu ISO 8601 UTC và hiển thị theo giờ Việt Nam. ERD, từ điển dữ liệu: [docs/DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

Chuyển dữ liệu từ SQL Server: [docs/MIGRATION_REPORT.md](MIGRATION_REPORT.md) (`scripts/migration/`).

## Triển khai

Tự động bằng GitHub Actions (`.github/workflows/deploy.yml`) khi push lên `main`: kiểm thử → migration D1 → tạo
`JWT_SECRET`/`WEBHOOK_SECRET` nếu chưa có (không in ra log) → `wrangler deploy` → nạp `seeds/demo_seed.sql` nếu database trống
→ smoke test. Sau đó `prod-check.yml` kiểm tra trang thật bằng Chromium (desktop + mobile) và lưu ảnh vào `docs/evidence/production/`.

| Thành phần        | Giá trị                                                                           |
| ----------------- | --------------------------------------------------------------------------------- |
| Địa chỉ công khai | `https://lynmart.pages.dev` (Pages chỉ chuyển tiếp tới Worker; `workers.dev` tắt) |
| Database          | D1 `lynmart` (một database chính thức)                                            |
| Secret GitHub     | `CLOUDFLARE_API_TOKEN`                                                            |

Triển khai thủ công:

```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put WEBHOOK_SECRET
npx wrangler secret put SMTP_PASS          # tùy chọn: SMTP_HOST, SMTP_USER, MAIL_FROM_EMAIL
npm run db:migrate:remote
npm run deploy
```

Bản thật cần đặt `DEMO_MODE` = `0` và cấu hình tài khoản ngân hàng. Hạn mức Free plan và rollback: [docs/DEPLOYMENT.md](DEPLOYMENT.md).

## Cấu trúc thư mục

```
src/                 Worker: index.ts, routes/, services/, lib/
migrations/          Schema D1 (nguồn chuẩn cho cấu trúc database)
seeds/               Dữ liệu demo cho local/test
wwwroot/             Giao diện khách (index, detail, cart, checkout, tracking, profile, ...) và admin/
tests/               unit/, integration/ (Worker + D1), e2e/ (trình duyệt)
scripts/migration/   SQL Server -> D1: export, chuyển đổi, đối soát
scripts/deploy/      Upload static assets khi không dùng Wrangler
legacy-dotnet/       Bản ASP.NET Core + SQL Server cũ (chỉ tham chiếu, chưa xóa)
docs/                Hồ sơ dự án
```

## Giới hạn đã biết

- Gửi email cần cấu hình SMTP (Gmail app password mới). Khi chưa có, email nằm trong `EmailOutbox`; mã đặt lại mật khẩu khi đó chưa tới được khách.
- Thanh toán QR được xác nhận tự động khi webhook SePay/ngân hàng gửi về, hoặc quản trị viên xác nhận thủ công; khách không tự xác nhận được.
- Nhân viên vẫn chỉ đọc như bản cũ; bật quyền ghi theo từng quyền là đề xuất chờ duyệt (US-ADM-09).

## Hồ sơ

[Project Charter](PROJECT_CHARTER.md) · [SRS](SRS.md) · [Backlog & User Stories](PRODUCT_BACKLOG.md) · [Use Cases](USE_CASES.md) · [Kiến trúc](ARCHITECTURE.md) · [Database](DATABASE_SCHEMA.md) · [API](API_DOCUMENTATION.md) · [UI/UX](UI_UX_DESIGN.md) · [Migration](MIGRATION_REPORT.md) · [Đối soát](DATA_RECONCILIATION.md) · [Triển khai](DEPLOYMENT.md) · [Test plan](TEST_PLAN.md) · [Test cases](TEST_CASES.md) · [RTM](TRACEABILITY_MATRIX.md) · [Defects](DEFECT_REPORT.md) · [Test report](TEST_REPORT.md) · [Bảo mật](SECURITY_REPORT.md) · [Hiệu năng](PERFORMANCE_REPORT.md) · [Nghiệm thu](../ACCEPTANCE_REPORT.md)

## Tác giả

Nawertyz1405 — dự án dùng trong hồ sơ xin việc (phát triển + QA).
