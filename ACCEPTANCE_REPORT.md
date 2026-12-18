# Acceptance Report – LYN Mart v2 (Web_Dat_Hang_Sieu_Thi)

Nghiệm thu **kỹ thuật** do nhóm thực hiện; không thay thế phê duyệt của chủ dự án.

| Mục                        | Giá trị                                                    |
| -------------------------- | ---------------------------------------------------------- |
| Baseline / tested / report | `b60160c` / `bd8e911` / commit chứa tài liệu này           |
| Ngày                       | 2026-12-16                                                 |
| Phạm vi                    | Toàn bộ repo; dữ liệu = script SQL Server trong repo       |
| Môi trường                 | local (workerd + D1 local), Cloudflare D1 remote `lynmart` |

## 1. Hiện trạng trước

ASP.NET Core 8 + SQL Server + EF Core; giao diện HTML/JS. 4 lỗ hổng Critical (IDOR theo SĐT, tự xác nhận thanh toán, đặt lại mật khẩu không xác minh, mật khẩu rõ), secret Gmail/JWT trong repo, quản trị hiển thị dữ liệu giả khi không tải được, giá gốc/đếm ngược giả, banner thương hiệu khác. Không có test tự động. Build không kiểm chứng được (NuGet bị chặn).

## 2. Thay đổi chính

| Nhóm     | Thay đổi                                                                                                                 | Lý do                                     | Kiểm chứng          |
| -------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | ------------------- |
| Added    | `src/` Worker, `migrations/`, `seeds/`, `tests/`, `scripts/`, `docs/`, CI                                                | Cloudflare + kiểm thử + hồ sơ             | test, đối soát      |
| Moved    | toàn bộ .NET → `legacy-dotnet/`                                                                                          | giữ để rollback, không xóa khi chưa duyệt | –                   |
| Modified | `wwwroot/js` (api, admin, admin-auth, checkout, profile, forgot, register, index, detail, cart, shared), HTML, CSS token | bảo mật, sửa lỗi, UI/UX                   | E2E, ảnh            |
| Added    | `css/tokens.css`, `css/admin.css`, `js/admin-form.js`, banner SVG, placeholder                                           | design system                             | ảnh, tương phản     |
| Removed  | `wwwroot/lib` (không dùng), 3 banner thương hiệu khác, `console.log` debug, secret trong appsettings                     | dư thừa, IP, bảo mật                      | grep tham chiếu = 0 |
| Modified | ảnh sản phẩm thu nhỏ (cùng tên)                                                                                          | hiệu năng                                 | ảnh chụp            |

## 3. Chức năng và thiết kế

Xem TRACEABILITY_MATRIX.md: 21/21 FR có triển khai và test PASS ở local; FR-NTF-01 (gửi email thật) và webhook SePay thật NOT RUN. UI: dữ liệu thật ở quản trị, không nội dung sai sự thật, token màu đạt AA cho chữ, form/modals có nhãn, không tràn ngang 390/1440 px. Chưa audit WCAG toàn diện, chưa thử thiết bị thật.

## 4. Kỹ thuật

| Tiêu chí                            | Kết quả                                                                                                        | Trạng thái                  | Evidence               |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------- |
| Clean code, format, lint, typecheck | 0 lỗi                                                                                                          | PASS                        | CI script, evidence    |
| Cloudflare Worker + assets          | cấu hình xong, bundle 112 KB (gzip 34 KB)                                                                      | BLOCKED (upload assets)     | DEPLOYMENT.md §6       |
| D1 production duy nhất              | `lynmart` tạo, migration + dữ liệu                                                                             | PASS                        | DATA_RECONCILIATION.md |
| Đối soát dữ liệu                    | 19/19 bảng khớp (local + remote), 0 mật khẩu rõ                                                                | PASS                        |                        |
| Transaction/concurrency             | oversell, double restock                                                                                       | PASS                        | TC-ORD-006/010         |
| Bảo mật                             | 0 Critical/High mở trong mã; DEF-009 cần thu hồi secret                                                        | PASS có điều kiện           | SECURITY_REPORT.md     |
| Hiệu năng                           | local p95 ≤ 28 ms                                                                                              | PASS local / remote NOT RUN | PERFORMANCE_REPORT.md  |
| Hồ sơ                               | Charter, SRS, backlog, UC, kiến trúc, DB, API, UI/UX, migration, test, RTM, defect, security, perf, deployment | PASS                        | docs/                  |
| GitHub push / CI trên GitHub        |                                                                                                                | BLOCKED (quyền repo)        |                        |

## 5. Số liệu

- Dữ liệu: 19 bảng, 314 dòng (gồm 15 dòng suy ra), 0 thiếu/thừa/lệch/orphan.
- Test: 73 áp dụng, 67 PASS, 0 FAIL, 3 BLOCKED, 3 NOT RUN; coverage dòng 86,9%.
- Defect: Critical 4 phát hiện / 4 sửa; High 7 / 7 (DEF-009 phần thu hồi secret còn mở); Medium 10 / 10; Low 2 / 2.

## 6. Kết luận

**CONDITIONALLY ACCEPTED (kỹ thuật)** cho phạm vi mã nguồn, database và kiểm thử local. Chưa đủ điều kiện ACCEPTED vì: (1) chưa deploy được Worker + giao diện lên Cloudflare và chưa chạy smoke/E2E trên URL thật; (2) chưa thu hồi mật khẩu ứng dụng Gmail/secret cũ; (3) chưa có export SQL Server production thật để chuyển và đối soát; (4) chưa push GitHub. Không được cutover cho tới khi 4 điều kiện trên hoàn tất và chủ dự án phê duyệt.

> Cập nhật 17/12/2026: connector Cloudflare có thể tải lên Worker (đã dùng cho NawDownloader edge), nhưng chỉ nhận mã gõ trực tiếp trong lệnh, không đọc được tệp; giao diện của dự án này là 1,6 MB tệp nhị phân/tĩnh (85 tệp) nên không chuyển được qua kênh đó một cách tin cậy. Cách mở khóa không đổi.
