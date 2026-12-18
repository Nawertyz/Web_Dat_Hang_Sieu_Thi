# Performance Report – LYN Mart v2

## Đo local (2026-12-16, commit bd8e911)

Môi trường: `wrangler dev` (workerd + D1 local) trên máy build 2 vCPU, 30 yêu cầu tuần tự mỗi endpoint, `scripts/bench.mjs`. **Không đại diện cho Cloudflare edge** – chỉ dùng so sánh tương đối và phát hiện truy vấn chậm.

| Endpoint                            |   n | p50 ms | p95 ms | max ms | lỗi |
| ----------------------------------- | --: | -----: | -----: | -----: | --: |
| GET /api/store/products             |  30 |   12.1 |   18.2 |   18.6 |   0 |
| GET /api/store/categories           |  30 |    9.4 |   13.6 |   16.2 |   0 |
| GET /api/store/promotions/available |  30 |   10.5 |   14.1 |   15.7 |   0 |
| GET /api/store/orders/by-phone      |  30 |   21.5 |   28.2 |   28.5 |   0 |
| POST /api/store/auth/login (PBKDF2) |  30 |   12.5 |   16.1 |   18.5 |   0 |
| GET / (static)                      |  30 |    4.1 |    9.3 |   14.3 |   0 |

Baseline bản .NET: **không đo được** (không build được do NuGet bị chặn, không có SQL Server).

## Tối ưu đã làm

- Ảnh sản phẩm 4,2 MB → 1,07 MB (giới hạn 600 px, JPEG q80, cùng tên file nên không đổi dữ liệu).
- Bỏ `wwwroot/lib` (Bootstrap/jQuery bản copy không dùng, 7,9 MB) khỏi gói tĩnh.
- Bỏ `EnsureSupportTablesAsync` (DDL trên mỗi request của bản cũ).
- Index cho đơn theo khách/ngày/trạng thái, thanh toán, lịch sử, thông báo.

## Điểm cần theo dõi

- `orders/by-phone` dựng DTO từng đơn (N+1 có giới hạn 200 đơn); với khách có nhiều đơn nên chuyển sang truy vấn gộp.
- CPU của PBKDF2 trên edge (giới hạn 10 ms) – **NOT RUN** cho tới khi deploy; nếu vượt, giảm `PASSWORD_ITERATIONS` hoặc dùng gói Paid.
- Không load test (không có môi trường staging riêng; không chạy trên production).
