# Product Backlog, Epic, Feature và User Story – LYN Mart v2

Trạng thái: Done = UI/API/DB xong và test PASS; Blocked = thiếu quyền/thông tin; Pending Approval = cần chủ dự án quyết định.

## Epic

| Epic             | Mục tiêu                  | Feature                                                               |
| ---------------- | ------------------------- | --------------------------------------------------------------------- |
| EP-01 Mua sắm    | Khách tìm và mua hàng     | F-CAT catalogue, F-CART giỏ, F-ORD đặt/theo dõi/hủy, F-PRM khuyến mãi |
| EP-02 Thanh toán | Nhận tiền an toàn         | F-PAY QR, webhook, hết hạn                                            |
| EP-03 Tài khoản  | Truy cập an toàn          | F-AUTH đăng ký/đăng nhập/khóa/quên mật khẩu, F-PRF hồ sơ              |
| EP-04 Vận hành   | Quản trị cửa hàng         | F-ADM sản phẩm, đơn, khách, nhân viên, báo cáo                        |
| EP-05 Nền tảng   | Cloudflare + một database | F-MIG chuyển dữ liệu, F-OPS CI/CD, triển khai                         |

## User Stories (rút gọn tiêu chí chấp nhận, test liên kết trong TRACEABILITY_MATRIX)

| US         | Story                                                                      | Ưu tiên | AC chính (Given/When/Then)                                                                                | Test                     | Trạng thái                                                                    |
| ---------- | -------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------- |
| US-CAT-01  | Là khách, tôi muốn tìm sản phẩm theo tên/thương hiệu/danh mục để mua nhanh | Must    | Given có sản phẩm "Sữa tươi…" When tìm "SỮA TƯƠI" Then thấy sản phẩm (không phân biệt hoa thường)         | TC-CAT-001               | Done                                                                          |
| US-AUTH-01 | Là khách mới, tôi muốn đăng ký bằng SĐT để mua hàng                        | Must    | SĐT sai định dạng → lỗi đúng trường, không ghi DB; SĐT/email trùng → từ chối; thành công → đăng nhập ngay | TC-AUTH-005, E2E-01      | Done                                                                          |
| US-AUTH-02 | Là người dùng, tôi muốn đăng nhập theo vai trò                             | Must    | Sai mật khẩu 401; khóa → 401 kèm lý do; 5 lần sai → 429                                                   | TC-AUTH-001..003         | Done                                                                          |
| US-AUTH-03 | Là khách quên mật khẩu, tôi muốn đặt lại bằng mã email                     | Must    | Không có mã → 400; mã sai → 400 và tăng đếm; mã đúng → đổi được, mã không dùng lại                        | TC-AUTH-010, E2E-05      | Done (gửi email thật Blocked: chưa có SMTP)                                   |
| US-PRF-01  | Là khách, tôi muốn sửa hồ sơ và đổi mật khẩu an toàn                       | Should  | Đổi mật khẩu cần mật khẩu hiện tại; đổi SĐT đổi luôn tên đăng nhập                                        | TC-AUTH-011, TC-AUTH-012 | Done                                                                          |
| US-CART-01 | Là khách, tôi muốn giỏ hàng lưu trên tài khoản                             | Must    | Chỉ chủ giỏ đọc/sửa (người khác 403)                                                                      | TC-CART-001, TC-SEC-002  | Done                                                                          |
| US-ORD-01  | Là khách, tôi muốn đặt hàng với tổng tiền đúng                             | Must    | Tạm tính, phí giao, mã tốt nhất, tổng; trừ kho; gửi lại cùng Idempotency-Key không tạo đơn thứ 2          | TC-ORD-001..005, E2E-02  | Done                                                                          |
| US-ORD-02  | Là cửa hàng, tôi muốn không bao giờ bán vượt tồn                           | Must    | Hai đơn đồng thời vượt tồn → đúng 1 thành công, tồn không âm                                              | TC-ORD-006/007           | Done                                                                          |
| US-ORD-03  | Là khách, tôi muốn theo dõi và hủy đơn chưa xác nhận                       | Must    | Hủy hoàn kho đúng 1 lần; đơn đã xác nhận không hủy được                                                   | TC-ORD-010/011, E2E-03   | Done                                                                          |
| US-PAY-01  | Là khách, tôi muốn trả bằng QR và thấy hạn thanh toán                      | Must    | Có mã QR, nội dung CK = mã đơn; quá hạn tự hủy, hoàn kho                                                  | TC-PAY-001/002/006       | Done                                                                          |
| US-PAY-02  | Là cửa hàng, tôi muốn đơn tự xác nhận khi tiền về                          | Must    | Sai secret 401; thiếu tiền 400; lặp webhook không ghi 2 lần                                               | TC-PAY-003               | Done (cấu hình SePay trên URL mới: Blocked)                                   |
| US-PAY-03  | Là cửa hàng, tôi không muốn khách tự đánh dấu đã trả                       | Must    | Khách gọi confirm-qr → 403                                                                                | TC-PAY-004               | Done                                                                          |
| US-ADM-01  | Là admin, tôi muốn thêm/sửa/xóa sản phẩm qua form rõ ràng                  | Must    | Form có nhãn, kiểm tra giá/tồn/danh mục; sản phẩm đã bán chỉ chuyển Hết hàng                              | TC-ADM-002               | Done                                                                          |
| US-ADM-02  | Là admin, tôi muốn chuyển trạng thái đơn theo quy trình                    | Must    | Chỉ hiện trạng thái hợp lệ; lịch sử ghi đủ; COD ghi đã thu khi giao                                       | TC-ADM-003/004, E2E-04   | Done                                                                          |
| US-ADM-03  | Là admin, tôi muốn khóa khách có lý do và báo email                        | Should  | Thiếu lý do → 400; khách bị chặn ngay                                                                     | TC-ADM-006, TC-SEC-003   | Done                                                                          |
| US-ADM-04  | Là admin, tôi muốn quản lý nhân viên an toàn                               | Should  | Mật khẩu bắt buộc, không tạo admin thứ 2 qua form, không xóa NV đã gắn đơn                                | TC-ADM-007               | Done                                                                          |
| US-ADM-05  | Là admin, tôi muốn báo cáo doanh thu đúng                                  | Must    | Không tính đơn hủy                                                                                        | TC-ADM-005               | Done                                                                          |
| US-ADM-06  | Là nhân viên, tôi chỉ được xem                                             | Must    | Ghi/báo cáo/nhân viên → 403                                                                               | TC-ADM-001               | Done                                                                          |
| US-ADM-09  | Là admin, tôi muốn cho phép nhân viên sửa theo từng quyền                  | Could   | —                                                                                                         | —                        | Pending Approval                                                              |
| US-PAY-05  | Thời hạn QR 10 phút thay vì 1 phút                                         | Should  | —                                                                                                         | —                        | Pending Approval (cấu hình `QR_PAYMENT_TTL_MINUTES`)                          |
| US-MIG-01  | Là chủ dự án, tôi muốn dữ liệu cũ chuyển đủ và đúng                        | Must    | Đối soát số dòng, checksum, tổng tiền, mật khẩu                                                           | reconcile.mjs            | Done với dữ liệu script; dữ liệu production thật Blocked                      |
| US-OPS-01  | Là chủ dự án, tôi muốn site chạy trên Cloudflare                           | Must    | URL workers.dev trả trang chủ và API                                                                      | smoke                    | Blocked một phần (upload static assets cần quyền mạng tới api.cloudflare.com) |

## Technical tasks / enablers

| ID   | Việc                                                                     | Trạng thái                              |
| ---- | ------------------------------------------------------------------------ | --------------------------------------- |
| T-01 | Schema D1 + trigger lịch sử + CHECK tồn kho                              | Done                                    |
| T-02 | Công cụ export → chuyển đổi → đối soát                                   | Done                                    |
| T-03 | Bỏ thư viện `wwwroot/lib` không dùng (7,9 MB), giảm ảnh 4,2 MB → 1,07 MB | Done                                    |
| T-04 | CI (format, lint, typecheck, test, dry-run deploy)                       | Done (chưa chạy trên GitHub: chưa push) |
