# Software Requirements Specification – LYN Mart v2

Nguồn yêu cầu: hành vi của bản ASP.NET (`legacy-dotnet/`, nguồn **Documented** qua code), giao diện `wwwroot/`, Master Prompt của chủ dự án. Trạng thái: **Confirmed** (giữ như bản cũ), **Inferred** (suy ra từ code/giao diện), **Proposed** (đề xuất mới, chờ duyệt).

## 1. Actors

| ID     | Actor           | Mục tiêu               | Quyền                                                                         |
| ------ | --------------- | ---------------------- | ----------------------------------------------------------------------------- |
| ACT-01 | Khách vãng lai  | Xem sản phẩm, đăng ký  | Đọc catalogue, khuyến mãi                                                     |
| ACT-02 | Khách hàng      | Mua hàng, theo dõi đơn | Giỏ, đơn, hồ sơ **của chính mình**                                            |
| ACT-03 | Nhân viên       | Tra cứu                | Xem sản phẩm/đơn/khách; không ghi, không xem báo cáo, không quản lý nhân viên |
| ACT-04 | Quản trị viên   | Vận hành cửa hàng      | Toàn quyền trang quản trị                                                     |
| ACT-05 | Ngân hàng/SePay | Báo giao dịch          | Gọi webhook có secret                                                         |
| ACT-06 | Cron Cloudflare | Hủy đơn QR quá hạn     | Nội bộ                                                                        |

## 2. Business Requirements

| ID     | Yêu cầu                                                   | Trạng thái                |
| ------ | --------------------------------------------------------- | ------------------------- |
| BRQ-01 | Khách đặt hàng trực tuyến, trả COD hoặc chuyển khoản QR   | Confirmed                 |
| BRQ-02 | Tồn kho chính xác, không bán vượt tồn                     | Confirmed                 |
| BRQ-03 | Dữ liệu khách hàng chỉ chủ tài khoản và cửa hàng xem được | Inferred                  |
| BRQ-04 | Vận hành chi phí 0đ trên Cloudflare Free                  | Confirmed (Master Prompt) |
| BRQ-05 | Một database nghiệp vụ duy nhất                           | Confirmed (Master Prompt) |

## 3. Business Rules

| ID        | Quy tắc                                                                                                                                                                                                           | Nguồn                                            | Trạng thái                                |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------- |
| BR-ORD-01 | Phí giao 15.000đ, miễn phí khi tạm tính ≥ 300.000đ                                                                                                                                                                | StoreController                                  | Confirmed                                 |
| BR-ORD-02 | Tổng = tạm tính + phí giao − giảm giá, không âm                                                                                                                                                                   | StoreController                                  | Confirmed                                 |
| BR-ORD-03 | Trừ kho ngay khi tạo đơn; hủy đơn hoàn kho đúng một lần                                                                                                                                                           | StoreController + OrderInventoryStatus           | Confirmed                                 |
| BR-ORD-04 | Khách chỉ hủy được đơn "Chờ xác nhận" hoặc "Chờ thanh toán QR"                                                                                                                                                    | StoreController                                  | Confirmed                                 |
| BR-ORD-05 | Chuyển trạng thái theo sơ đồ: Chờ xác nhận → Đã xác nhận → Đang chuẩn bị → Đang giao → Đã giao; Chờ thanh toán QR → Đã xác nhận; mọi trạng thái chưa kết thúc → Đã hủy; Đã giao/Đã hủy/Hết hạn là trạng thái cuối | Bản cũ cho phép mọi chuyển đổi                   | Inferred (sửa DEF-012)                    |
| BR-ORD-06 | Đơn thanh toán online được ghi đã thanh toán khi cửa hàng xác nhận đơn; COD ghi đã thanh toán khi giao thành công                                                                                                 | AdminController (bản cũ ghi cả COD khi xác nhận) | Inferred (sửa DEF-013)                    |
| BR-ORD-07 | Đơn của khách luôn thuộc tài khoản đang đăng nhập; SĐT nhận hàng là SĐT tài khoản                                                                                                                                 | Bản cũ tạo/gắn khách theo SĐT nhập               | Inferred (sửa DEF-003)                    |
| BR-PAY-01 | Đơn QR có hạn thanh toán `QR_PAYMENT_TTL_MINUTES` (mặc định 1 phút như code cũ); quá hạn tự hủy và hoàn kho                                                                                                       | StoreController                                  | Confirmed; thời lượng 10 phút là Proposed |
| BR-PAY-02 | Xác nhận chuyển khoản khi số tiền ≥ tổng đơn và nội dung chứa mã `LYNxxxxxx`; một mã giao dịch chỉ dùng một lần                                                                                                   | StoreController                                  | Confirmed + bổ sung chống lặp             |
| BR-PAY-03 | Khách không tự xác nhận đã thanh toán                                                                                                                                                                             | —                                                | Inferred (sửa DEF-002)                    |
| BR-PRM-01 | Mã hoạt động khi trạng thái "Hoạt động" và trong khoảng ngày                                                                                                                                                      | StoreController                                  | Confirmed                                 |
| BR-PRM-02 | Đơn tối thiểu đọc từ mô tả "từ 100.000đ"                                                                                                                                                                          | StoreController                                  | Confirmed                                 |
| BR-PRM-03 | Mã khách thân thiết (mô tả chứa "khách hàng thân thiết" hoặc GIAM20) cần tổng đơn đã thanh toán ≥ 15.000.000đ                                                                                                     | StoreController                                  | Confirmed                                 |
| BR-PRM-04 | Giảm = làm tròn ngân hàng(tạm tính × %); tự áp mã giảm nhiều nhất nếu khách không nhập mã                                                                                                                         | StoreController                                  | Confirmed                                 |
| BR-PRM-05 | Mã có số lượt bị trừ 1 lượt mỗi đơn; hết lượt thì không áp dụng                                                                                                                                                   | StoreController                                  | Confirmed + chống tranh chấp              |
| BR-ACC-01 | Mật khẩu tối thiểu 6 ký tự (admin đổi mật khẩu: 8)                                                                                                                                                                | Giao diện                                        | Confirmed / Proposed (8 ký tự admin)      |
| BR-ACC-02 | Tài khoản bị khóa không đăng nhập được, phiên đang mở bị chặn ngay                                                                                                                                                | AdminCustomerStatus                              | Confirmed                                 |
| BR-ACC-03 | Sai mật khẩu 5 lần trong 15 phút thì tạm chặn                                                                                                                                                                     | —                                                | Proposed (đã triển khai)                  |
| BR-ACC-04 | Đặt lại mật khẩu bằng mã 6 số gửi email, hiệu lực 10 phút, 5 lần thử, dùng một lần                                                                                                                                | —                                                | Proposed (đã triển khai, sửa DEF-004)     |
| BR-RPT-01 | Doanh thu không tính đơn "Đã hủy"/"Hết hạn thanh toán"                                                                                                                                                            | —                                                | Inferred (sửa DEF-011)                    |
| BR-CAT-01 | Sản phẩm đã có trong đơn không bị xóa cứng, chuyển "Hết hàng"                                                                                                                                                     | AdminController                                  | Confirmed                                 |

## 4. Functional Requirements

| ID         | Tên                                                                            | Actor      | Mô tả tóm tắt                                                               | Trạng thái                             |
| ---------- | ------------------------------------------------------------------------------ | ---------- | --------------------------------------------------------------------------- | -------------------------------------- |
| FR-CAT-01  | Danh sách/tìm/lọc sản phẩm                                                     | ACT-01,02  | Tìm theo tên, thương hiệu, danh mục (không phân biệt hoa thường tiếng Việt) | Done, tested                           |
| FR-CAT-02  | Chi tiết sản phẩm, danh mục kèm thương hiệu                                    | ACT-01,02  |                                                                             | Done, tested                           |
| FR-AUTH-01 | Đăng ký                                                                        | ACT-01     | SĐT 10 số bắt đầu 0, email hợp lệ, mật khẩu ≥ 6                             | Done, tested                           |
| FR-AUTH-02 | Đăng nhập khách/nhân viên/admin                                                | ACT-01..04 | JWT 8 giờ                                                                   | Done, tested                           |
| FR-AUTH-03 | Kiểm tra khóa phiên                                                            | ACT-02..04 | `session-status` chỉ dựa trên token                                         | Done, tested                           |
| FR-AUTH-05 | Quên mật khẩu 2 bước                                                           | ACT-02     | BR-ACC-04                                                                   | Done, tested (gửi email thật: NOT RUN) |
| FR-PRF-01  | Xem/sửa hồ sơ, đổi SĐT (đổi tên đăng nhập), đổi mật khẩu cần mật khẩu hiện tại | ACT-02     |                                                                             | Done, tested                           |
| FR-CART-01 | Giỏ hàng đồng bộ server                                                        | ACT-02     | Thêm/gộp/sửa/xóa/xóa hết                                                    | Done, tested                           |
| FR-ORD-01  | Đặt hàng                                                                       | ACT-02     | BR-ORD-01..03,07, BR-PRM-*, Idempotency-Key                                 | Done, tested                           |
| FR-ORD-02  | Theo dõi đơn của mình                                                          | ACT-02     |                                                                             | Done, tested                           |
| FR-ORD-03  | Hủy đơn                                                                        | ACT-02,04  | BR-ORD-03,04                                                                | Done, tested                           |
| FR-PAY-01  | Mã QR VietQR + đếm ngược hạn                                                   | ACT-02     |                                                                             | Done, tested                           |
| FR-PAY-02  | Webhook SePay/chuyển khoản                                                     | ACT-05     | BR-PAY-02                                                                   | Done, tested                           |
| FR-PAY-03  | Hủy đơn QR quá hạn (khi đọc + cron 5 phút)                                     | ACT-06     | BR-PAY-01                                                                   | Done, tested                           |
| FR-PAY-04  | Admin xác nhận QR thủ công                                                     | ACT-04     |                                                                             | Done, tested                           |
| FR-ADM-01  | Quản lý sản phẩm (form có kiểm tra)                                            | ACT-04     |                                                                             | Done, tested                           |
| FR-ADM-02  | Quản lý đơn: lọc, chi tiết, chuyển trạng thái hợp lệ, lịch sử                  | ACT-03,04  | BR-ORD-05,06                                                                | Done, tested                           |
| FR-ADM-03  | Quản lý khách: sửa, khóa có lý do + email                                      | ACT-03,04  |                                                                             | Done, tested                           |
| FR-ADM-04  | Quản lý nhân viên, phân quyền, khóa                                            | ACT-04     |                                                                             | Done, tested                           |
| FR-ADM-05  | Báo cáo doanh thu, top sản phẩm, trạng thái                                    | ACT-04     | BR-RPT-01                                                                   | Done, tested                           |
| FR-NTF-01  | Email + thông báo trong DB khi đặt/hủy/đổi trạng thái/thanh toán               | hệ thống   |                                                                             | Done (SMTP thật NOT RUN)               |

## 5. Non-functional Requirements

| ID          | Yêu cầu                                                | Đo/ngưỡng                           | Trạng thái                                  |
| ----------- | ------------------------------------------------------ | ----------------------------------- | ------------------------------------------- |
| NFR-SEC-01  | Không IDOR: mọi tài nguyên khách gắn với token         | Test TC-SEC-002                     | Đạt                                         |
| NFR-SEC-02  | Không lưu mật khẩu rõ                                  | Đối soát: 0 mật khẩu rõ             | Đạt                                         |
| NFR-SEC-03  | Không secret trong mã nguồn                            | Quét repo                           | Đạt (lịch sử Git cũ vẫn chứa – cần thu hồi) |
| NFR-PERF-01 | API catalogue p95 < 200 ms tại edge                    | Đo local p95 18 ms; remote: chưa đo | Một phần                                    |
| NFR-CPU-01  | Mỗi yêu cầu < 10 ms CPU (Free)                         | Chưa đo trên Cloudflare             | NOT RUN                                     |
| NFR-INT-01  | Không bán vượt tồn, không hoàn kho 2 lần khi đồng thời | TC-ORD-006, TC-ORD-010              | Đạt                                         |
| NFR-A11Y-01 | Tương phản WCAG AA cho token màu                       | docs/UI_UX_DESIGN.md                | Đạt với token; chưa audit toàn bộ trang     |
| NFR-COMP-01 | Hoạt động 390 px → 1440 px                             | Ảnh chụp, không tràn ngang          | Đạt trên các trang đã chụp                  |
| NFR-DATA-01 | Tiền chính xác tới 1/100 đồng, không dùng REAL         | Schema + đối soát                   | Đạt                                         |

## 6. Glossary và quy ước

- **Đơn vị tiền**: API trả đồng (number); DB lưu 1/100 đồng (INTEGER).
- **Thời gian**: DB lưu UTC ISO 8601; API trả giờ Việt Nam `+07:00`; báo cáo gom theo ngày Việt Nam.
- **Mã đơn**: `LYN` + 6 chữ số mã đơn (vd. `LYN000012`); trang quản trị hiển thị `#ORDER12` như bản cũ.
- **Mã lỗi**: 400 dữ liệu sai, 401 chưa đăng nhập/khóa, 403 không có quyền, 404 không tồn tại, 409 xung đột đồng thời, 410 QR hết hạn, 413 dữ liệu quá lớn, 429 quá số lần.
