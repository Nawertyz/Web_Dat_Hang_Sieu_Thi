# API – LYN Mart v2

Base: cùng origin với website (`/api`). JSON UTF-8. Lỗi: `{ "message": "…" }` với mã 400/401/403/404/409/410/413/429/500. Xác thực: `Authorization: Bearer <JWT>` (HS256, 8 giờ, nhận từ đăng nhập/đăng ký). Tiền là số đồng; thời gian `yyyy-MM-ddTHH:mm:ss.fff+07:00`.

Khác bản .NET: các endpoint đánh dấu 🔒 trước đây không cần đăng nhập.

## Công khai

| Method | Path                                         | Mô tả                                                                                                                                            |
| ------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | /api/health                                  | `{status, database, products}`                                                                                                                   |
| GET    | /api/store/products?q=&cat=                  | Danh sách `ProductDto` `{id,name,price,stock,isOutOfStock,img,brand,unit,desc,productInfo,categoryId,categoryName}`                              |
| GET    | /api/store/products/{id}                     | Một sản phẩm, 404 nếu không có                                                                                                                   |
| GET    | /api/store/categories                        | `[{id,name,brands[]}]`                                                                                                                           |
| GET    | /api/store/promotions/available?orderAmount= | Danh sách mã; nếu có token khách thì tính điều kiện khách thân thiết theo tài khoản đó (không còn theo `phone` tùy ý)                            |
| POST   | /api/store/promotions/validate               | `{code, orderAmount}` → `{valid, code, message, discountAmount, promotionId, name, percent, autoApplied}`                                        |
| POST   | /api/store/auth/register                     | `{fullName, phone, email, password}` → hồ sơ + `token`                                                                                           |
| POST   | /api/store/auth/login                        | `{phone, password}` (`phone` = SĐT, tên đăng nhập nhân viên hoặc `admin`) → hồ sơ + `token` + `redirectUrl`. 401 sai/khóa, 429 quá 5 lần/15 phút |
| GET    | /api/store/auth/session-status               | Có token: `{isLocked, exists, reason}` của chính tài khoản; không token: `{isLocked:false, exists:false}`                                        |
| POST   | /api/store/auth/forgot-password              | `{phone}` → thông báo chung; gửi mã 6 số nếu SĐT có email                                                                                        |
| POST   | /api/store/auth/reset-password               | `{phone, code, password}` (mới bắt buộc `code`)                                                                                                  |
| GET    | /api/store/orders/{id}/payment-qr-image      | 302 tới ảnh VietQR khi đơn QR còn chờ thanh toán                                                                                                 |
| POST   | /api/store/orders/{id}/expire-if-needed      | Chỉ hủy khi đã quá hạn thật (bản cũ hủy ngay)                                                                                                    |
| POST   | /api/store/payments/webhook/sepay            | Header `Authorization: Apikey <WEBHOOK_SECRET>`; body SePay `{id, content                                                                        | description, transferAmount | amount}` |
| POST   | /api/store/payments/webhook/bank-transfer    | `{secret, orderCode, transferContent, amount, transactionId?}`                                                                                   |

## Khách hàng (🔒 token vai trò KhachHang, `{phone}` phải là SĐT của token)

| Method             | Path                                      | Mô tả                                                                                                                                                                                                                      |
| ------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET / PUT          | /api/store/users/{phone}                  | Hồ sơ; PUT `{fullName, phone, email, address, password?, currentPassword?}` → trả `token` mới                                                                                                                              |
| GET / PUT / DELETE | /api/store/cart/{phone}                   | Giỏ `CartDto`; PUT `{items:[{productId,qty}]}` thay toàn bộ                                                                                                                                                                |
| POST               | /api/store/cart/{phone}/items             | `{productId, qty}` cộng dồn                                                                                                                                                                                                |
| PUT / DELETE       | /api/store/cart/{phone}/items/{productId} | Sửa số lượng (0 = xóa) / xóa                                                                                                                                                                                               |
| POST               | /api/store/orders                         | Header tùy chọn `Idempotency-Key`; body `{phone, receiver, email, city, district, ward, address, payment, deliveryLabel, note, promoCode, items}` → `OrderDto`. 400 dữ liệu sai/SĐT khác tài khoản, 409 tồn kho/mã vừa đổi |
| GET                | /api/store/orders/by-phone/{phone}        | Đơn của tôi                                                                                                                                                                                                                |
| GET                | /api/store/orders/{id}                    | `OrderDto` (403 nếu không phải của tôi)                                                                                                                                                                                    |
| GET                | /api/store/orders/{id}/payment-qr         | Thông tin QR, 410 nếu hết hạn                                                                                                                                                                                              |
| GET                | /api/store/orders/{id}/payment-status     | `{paid, expired, status, paymentStatus}`                                                                                                                                                                                   |
| POST               | /api/store/orders/{id}/cancel             | `{lyDoHuy}`                                                                                                                                                                                                                |
| POST               | /api/store/orders/{id}/invalidate-qr      | Bỏ thanh toán QR đang chờ                                                                                                                                                                                                  |

`OrderDto`: `{id, code, createdAt, createdAtText, receiver, phone, address, payment, deliveryLabel, note, total, subtotal, shippingFee, discountAmount, appliedPromoCode, status, statusText, canCancel, isPaid, qrCodeUrl, qrTransferContent, qrBankName, qrBankAccount, qrAccountName, qrExpiresAt, qrRemainingSeconds, qrExpired, cancelReason, items[{id,name,img,brand,unit,price,qty}]}` – giống bản cũ.

## Quản trị (🔒 Admin hoặc NhanVien; ✏️ chỉ Admin)

| Method                       | Path                                            | Mô tả                                                                                                      |
| ---------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| GET                          | /api/admin/categories, /suppliers               | Danh mục, nhà cung cấp                                                                                     |
| GET                          | /api/admin/products?q=&categoryId=&status=      | Sản phẩm                                                                                                   |
| POST ✏️ / PUT ✏️ / DELETE ✏️ | /api/admin/products[/{id}]                      | `{tenSP, gia, soLuongTon, maLoai, maNCC, hinhAnh, moTa, trangThai}`; xóa sản phẩm đã bán → chuyển Hết hàng |
| GET                          | /api/admin/orders?q=&from=&to=&status=          | `from/to` là ngày Việt Nam `yyyy-MM-dd`                                                                    |
| GET                          | /api/admin/orders/{id}                          | Chi tiết + `paymentStatus`, `allowedStatuses`, `history[]` (mới)                                           |
| PUT ✏️                       | /api/admin/orders/{id}/status                   | `{trangThai}`; ngoài `allowedStatuses` → 400                                                               |
| POST ✏️                      | /api/admin/orders/{id}/cancel                   | `{lyDoHuy}`                                                                                                |
| POST ✏️                      | /api/store/orders/{id}/confirm-qr               | Xác nhận đã nhận tiền QR                                                                                   |
| GET                          | /api/admin/customers?q=, /customers/{id}        | `tongTienDaMua` không tính đơn hủy                                                                         |
| PUT ✏️                       | /api/admin/customers/{id}, /customers/{id}/lock | `{isLocked, reason}` (reason bắt buộc khi khóa)                                                            |
| GET/POST/PUT/DELETE ✏️       | /api/admin/employees[/{id}]                     | Admin only; POST cần `password`                                                                            |
| PUT ✏️                       | /api/admin/employees/{id}/permissions           | `{isLocked, canManage…}`                                                                                   |
| PUT ✏️                       | /api/admin/admin-password                       | `{oldPassword, newPassword ≥ 8}`                                                                           |
| GET ✏️                       | /api/admin/reports?from=&to=                    | `{totalRevenue, totalOrders, totalCustomers, dateRange, daily[], topProducts[], statusCounts[]}`           |

## Ví dụ

```bash
curl -s -X POST $BASE/api/store/auth/login -H 'content-type: application/json' -d '{"phone":"0901111111","password":"***"}'
curl -s $BASE/api/store/orders/by-phone/0901111111 -H "authorization: Bearer $TOKEN"
curl -s -X POST $BASE/api/store/payments/webhook/sepay -H "Authorization: Apikey $WEBHOOK_SECRET" \
  -H 'content-type: application/json' -d '{"id":123,"content":"LYN000012 thanh toan","transferAmount":158960}'
```
