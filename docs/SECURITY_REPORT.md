# Security Report – LYN Mart v2

Phạm vi: mã nguồn trong repo, API Worker chạy local, cấu hình. Không kiểm thử xâm nhập trên hệ thống production cũ. Không tuyên bố an toàn tuyệt đối.

## Threat model tóm tắt

Tài sản: tài khoản khách/nhân viên/admin, dữ liệu cá nhân (tên, SĐT, email, địa chỉ), đơn hàng, trạng thái thanh toán, tồn kho. Kẻ tấn công: người dùng Internet, khách đã đăng nhập muốn xem/sửa dữ liệu người khác, người giả mạo webhook.

## Findings

| ID     | Mức      | Thành phần                                                                     | Bằng chứng (đã che) | Sửa                                     | Retest                  | Rủi ro còn lại                                                                                                   |
| ------ | -------- | ------------------------------------------------------------------------------ | ------------------- | --------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| SEC-01 | Critical | API khách theo SĐT (IDOR)                                                      | DEF-001             | token + chủ sở hữu                      | TC-SEC-002              | –                                                                                                                |
| SEC-02 | Critical | Tự xác nhận thanh toán                                                         | DEF-002             | admin-only                              | TC-PAY-004              | –                                                                                                                |
| SEC-03 | Critical | Đặt lại mật khẩu không xác minh                                                | DEF-004             | mã email                                | TC-AUTH-010             | phụ thuộc bảo mật hộp thư khách                                                                                  |
| SEC-04 | Critical | Mật khẩu rõ                                                                    | DEF-005             | PBKDF2-SHA256 20.000 vòng, salt 16 byte | đối soát                | 20.000 < khuyến nghị OWASP (600.000) do giới hạn 10 ms CPU; nâng khi lên gói trả phí, hash tự nâng khi đăng nhập |
| SEC-05 | High     | Secret trong `appsettings.json` (Gmail app password `xfok…`, JWT key, webhook) | DEF-009             | gỡ khỏi mã                              | quét repo               | **Còn trong lịch sử Git cũ** – cần thu hồi mật khẩu ứng dụng Gmail, đổi webhook SePay; JWT mới ngẫu nhiên        |
| SEC-06 | High     | Mật khẩu admin mặc định                                                        | DEF-006             | bỏ                                      | TC-AUTH-004             | –                                                                                                                |
| SEC-07 | High     | Hủy đơn QR người khác                                                          | DEF-007             |                                         | TC-PAY-001              | –                                                                                                                |
| SEC-08 | Medium   | Dò tài khoản (session-status, forgot)                                          | DEF-008             | thông báo chung                         | TC-SEC-004, TC-AUTH-010 | đăng nhập vẫn phân biệt "SĐT chưa đăng ký" như bản cũ (giữ trải nghiệm; có giới hạn 5 lần)                       |
| SEC-09 | Medium   | Brute force đăng nhập                                                          | –                   | 5 lần/15 phút/tài khoản                 | TC-AUTH-003             | chưa giới hạn theo IP                                                                                            |
| SEC-10 | Medium   | Webhook replay, fail-open                                                      | DEF-016             |                                         | TC-PAY-003/005          | –                                                                                                                |
| SEC-11 | Medium   | Nhân viên gọi API báo cáo/nhân viên                                            | –                   | admin-only                              | TC-ADM-001              | –                                                                                                                |
| SEC-12 | Low      | CORS `AllowAnyOrigin` (bản cũ)                                                 | –                   | bỏ CORS (cùng origin)                   | –                       | –                                                                                                                |
| SEC-13 | Low      | Ảnh sản phẩm nhận `javascript:` URL                                            | –                   | chặn                                    | review                  | ảnh là URL tự nhập của admin                                                                                     |

## Kiểm soát đã có

- JWT HS256 chỉ chấp nhận `alg=HS256`, kiểm `iss/aud/exp`; tài khoản bị khóa/xóa bị chặn ngay ở mỗi yêu cầu.
- Prepared statements cho mọi truy vấn; không có SQL động từ input (danh sách cột/bảng cố định).
- Giới hạn kích thước JSON 64 KB, độ dài từng trường, số dòng giỏ/đơn.
- `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` cho API.
- XSS: frontend dùng hàm `esc()` khi ghép HTML ở trang quản trị; email dùng `htmlEncode`. Chưa có Content-Security-Policy cho trang (Bootstrap/Font Awesome qua CDN) – đề xuất.
- Không ghi log dữ liệu cá nhân; lỗi trả thông báo chung, chi tiết chỉ trong log Worker.

## Dependency

`npm audit` (2026-12-16): 0 lỗ hổng (cả runtime `hono`, `worker-mailer` và dev dependency). Bundle production chỉ gồm `src/` + 2 gói runtime.
