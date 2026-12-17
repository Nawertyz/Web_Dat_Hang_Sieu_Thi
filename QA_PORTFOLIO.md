# LYN Mart Web | Hồ sơ kiểm thử

Báo cáo ngày 17/12/2026 ghi nhận kết quả của bản thử nghiệm 2.0 sử dụng Worker, D1 cục bộ và Chromium. Nhánh này giữ mã ứng dụng gốc và bổ sung hồ sơ QA. Kết quả dưới đây chỉ áp dụng cho bản 2.0 trong gói bàn giao riêng.

## Phạm vi

Đạt 55 bài đơn vị và tích hợp, 6 kịch bản E2E. Chưa nghiệm thu dịch vụ gửi email, chuyển khoản và webhook trên môi trường thật.

## Tình huống kiểm thử

Dùng dữ liệu mẫu để tạo tài khoản, đặt COD, theo dõi và hủy đơn. Kiểm tra riêng quyền truy cập trang quản trị khi chưa đăng nhập.

## Xác minh

[Xem kết quả từng kịch bản](qa/e2e.json). Chạy lệnh sau bằng Node.js 22 trở lên tại thư mục gốc.

```sh
node --test qa/verify.test.mjs
```

Lệnh kiểm tra tính đầy đủ của báo cáo và minh họa điều kiện nghiệp vụ bằng dữ liệu giả lập. Để chạy lại toàn bộ E2E cần bản 2.0 và cơ sở dữ liệu thử riêng.
