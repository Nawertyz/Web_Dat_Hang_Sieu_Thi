# Test Report – LYN Mart v2

| Mục         | Giá trị                                                                              |
| ----------- | ------------------------------------------------------------------------------------ |
| Repository  | Web_Dat_Hang_Sieu_Thi (bản sao local, chưa push)                                     |
| Baseline    | `b60160c` (mã nguồn zip sha256 `8611b02b…`)                                          |
| Tested code | `bd8e911`                                                                            |
| Ngày        | 2026-12-16 (UTC+7)                                                                   |
| Runtime     | Node 22.23, Wrangler 4.174, workerd/Miniflare, Vitest 4.1.12, Chrome (google-chrome) |
| Dữ liệu     | `seeds/demo_seed.sql` (chuyển từ script SQL Server cũ)                               |

## Kết quả theo bộ

| Bộ                                                 | Total | PASS | FAIL | BLOCKED | NOT RUN | N/A | Lệnh                                                        |
| -------------------------------------------------- | ----: | ---: | ---: | ------: | ------: | --: | ----------------------------------------------------------- |
| Static: typecheck / lint / format                  |     3 |    3 |    0 |       0 |       0 |   0 | `npm run typecheck && npm run lint && npm run format:check` |
| Unit                                               |    11 |   11 |    0 |       0 |       0 |   0 | `npm test`                                                  |
| Integration/API/DB/Security (Worker + D1 local)    |    44 |   44 |    0 |       0 |       0 |   0 | `npm test`                                                  |
| E2E trình duyệt (local)                            |     6 |    6 |    0 |       0 |       0 |   0 | `npm run test:e2e -- http://127.0.0.1:8787`                 |
| Visual (24 ảnh)                                    |     1 |    1 |    0 |       0 |       0 |   0 | `node tests/e2e/screenshots.mjs`                            |
| Migration: đối soát local                          |     1 |    1 |    0 |       0 |       0 |   0 | `reconcile.mjs`                                             |
| Migration: đối soát D1 remote                      |     1 |    1 |    0 |       0 |       0 |   0 | checksum qua Cloudflare API                                 |
| Smoke/E2E trên Cloudflare                          |     2 |    0 |    0 |       2 |       0 |   0 | chờ upload static assets                                    |
| Email SMTP thật, webhook SePay thật, thiết bị thật |     3 |    0 |    0 |       0 |       3 |   0 | thiếu thông tin xác thực/thiết bị                           |
| Build .NET baseline                                |     1 |    0 |    0 |       1 |       0 |   0 | NuGet bị chặn                                               |

Tổng áp dụng 73; PASS 67, FAIL 0, BLOCKED 3, NOT RUN 3. Tỷ lệ PASS = 67/(67+0) = 100%; tỷ lệ thực thi = 67/73 = 91,8%.

Lỗi trong quá trình: E2E lần đầu phát hiện DEF-015 (đăng ký không lưu token) → sửa → chạy lại PASS. Lần chạy E2E thứ hai FAIL do test thao tác trước khi trang thanh toán tải xong (lỗi kịch bản test, đã thêm chờ đúng điều kiện), không phải lỗi sản phẩm.

## Coverage (istanbul, `src/**`)

Statements 81,7% · Branches 68,8% · Functions 86,1% · Lines 86,9%. Thấp nhất: `routes/admin.ts` 68% dòng (các nhánh lỗi sửa khách/nhân viên), `services/email.ts` 77% (đường gửi SMTP thật không chạy trong test). Mutation testing: không thực hiện.

Evidence: log trong thư mục evidence của lượt làm việc (coverage.txt, e2e_local.log, bench_local.md), ảnh `docs/screenshots/before|after/`.
