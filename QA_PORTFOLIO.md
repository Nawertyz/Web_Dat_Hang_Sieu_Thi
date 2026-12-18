# LYN Mart Web | Hồ sơ kiểm thử

## Mua hàng và quản lý đơn

**Điều kiện** — Chạy bản demo với dữ liệu thử riêng theo [README](README.md). Dùng Chromium và D1 cục bộ.

**Thực hiện** — Đăng ký khách mới, thêm vào giỏ và đặt COD. Mở trang theo dõi đơn, sau đó hủy đơn. Dùng phiên chưa đăng nhập để thử mở trang quản trị.

**Tiêu chí chấp nhận** — Đơn đã tạo xuất hiện trong lịch sử, có thể hủy theo trạng thái. Trang quản trị chặn phiên chưa xác thực.

**Đối chiếu** — E2E-01 đến E2E-03, E2E-06 trong [mã tự động](tests/e2e/run-e2e.mjs) và [kết quả E2E](docs/qa-20261217/e2e.json). [Ảnh giao diện](docs/screenshots/after/desktop-checkout.png).

Đợt kiểm tra ngày 17/12/2026 đạt 55 kiểm thử đơn vị và tích hợp, 6 E2E. Kết quả phản ánh môi trường cục bộ. Chưa xác minh thanh toán, gửi thư hoặc chuyển dữ liệu khách hàng thật trên máy chủ.

## Chạy lại

Sau khi cài các phụ thuộc trong README, chạy từ thư mục gốc bằng Bash với Chrome đã cài. Bộ E2E tạo dữ liệu thử riêng.

```bash
bash tests/e2e/local-ci.sh
```

## Từ yêu cầu đến nghiệm thu

1. [Yêu cầu](docs/SRS.md) · [User story](docs/PRODUCT_BACKLOG.md) · [Use case](docs/USE_CASES.md)
2. [Kiến trúc](docs/ARCHITECTURE.md) · [Cơ sở dữ liệu](docs/DATABASE_SCHEMA.md) · [API](docs/API_DOCUMENTATION.md)
3. [Kế hoạch](docs/TEST_PLAN.md) · [Ca kiểm thử](docs/TEST_CASES.md) · [Ma trận truy vết](docs/TRACEABILITY_MATRIX.md)
4. [Lỗi đã ghi nhận](docs/DEFECT_REPORT.md) · [Báo cáo gốc](docs/TEST_REPORT.md) · [Cấu hình CI](.github/workflows/ci.yml) · [Triển khai](docs/DEPLOYMENT.md)

[Số liệu Vitest](docs/qa-20261217/tests.txt)
