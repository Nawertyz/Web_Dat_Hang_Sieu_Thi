# Test Plan – LYN Mart v2

**Mục tiêu:** chứng minh API Worker giữ đúng nghiệp vụ bản .NET (trừ các sửa lỗi có chủ đích), dữ liệu chuyển sang D1 đầy đủ và chính xác, lỗ hổng đã biết được đóng, giao diện hoạt động trên điện thoại và máy tính.

**Phạm vi:** `src/` (API), `migrations/`, `scripts/migration/`, `wwwroot/` (luồng chính). Ngoài phạm vi: `legacy-dotnet/` (chỉ tham chiếu), cổng Momo/VNPay.

| Cấp/loại                 | Công cụ                                                                     | Môi trường                                        | Ghi chú                                          |
| ------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ |
| Static                   | tsc strict, ESLint, Prettier, review SQL                                    | Node 22                                           | Bắt buộc trong CI                                |
| Unit                     | Vitest                                                                      | workerd                                           | tiền, làm tròn, giờ VN, slug, crypto             |
| Integration/API/Database | Vitest + `@cloudflare/vitest-plugin`, D1 local thật + migration thật + seed | workerd + D1 local                                | không mock DB; test đồng thời bằng `Promise.all` |
| Migration                | `json-to-d1 --dry-run`, `reconcile.mjs`                                     | local D1 + remote D1                              | checksum, tổng tiền, mật khẩu                    |
| E2E                      | Playwright-core + Chrome                                                    | `wrangler dev` (local); URL Cloudflare khi deploy | UI → API → D1 → UI                               |
| Visual/responsive        | `tests/e2e/screenshots.mjs`                                                 | 390 px, 1440 px                                   | đo tràn ngang, lỗi console                       |
| Security                 | test tích hợp (IDOR, token giả, injection, brute force), review             | local                                             | không quét trên production                       |
| Performance              | `scripts/bench.mjs`                                                         | local; remote khi deploy                          | không load test production                       |

**Kỹ thuật thiết kế:** phân vùng tương đương và giá trị biên (SĐT 9/10/11 số, tồn kho = số đặt ± 1, ngưỡng 300.000đ, ngưỡng 15.000.000đ, 5 lần sai mật khẩu, làm tròn .5), bảng quyết định (khuyến mãi: hoạt động × đủ đơn tối thiểu × khách thân thiết × còn lượt), chuyển trạng thái (sơ đồ đơn hàng), use case (UC-01..06), error guessing (gửi lặp, đồng thời, JSON hỏng).

**Tiêu chí vào:** schema migration chạy được, seed hợp lệ. **Tiêu chí ra:** test bắt buộc PASS, không lỗi Critical/High mở, đối soát PASS, ảnh chụp không lỗi console/tràn. Test không chạy được ghi BLOCKED/NOT RUN kèm lý do.

**Rủi ro:** D1 local (Miniflare) có thể khác D1 remote ở giới hạn → các luồng chính phải chạy lại trên remote sau khi deploy (hiện BLOCKED).
