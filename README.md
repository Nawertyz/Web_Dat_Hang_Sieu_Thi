# LYN Mart – Website đặt hàng siêu thị

Website bán hàng tạp hóa: khách đặt hàng (COD hoặc QR), theo dõi đơn; quản trị viên quản lý sản phẩm, đơn hàng, khách hàng và doanh thu (Cloudflare Workers + D1).

**Demo:** https://lynmart.pages.dev — khách `0901111111`, nhân viên `0901000003`, quản trị `admin`; mật khẩu `123456` (dữ liệu mẫu). Thanh toán trên bản demo là giả lập.

## Dự án dùng để làm gì

Siêu thị mini muốn nhận đơn online thay vì chỉ bán tại quầy. LYN Mart là website đặt hàng cho khách và trang quản trị cho cửa hàng:

- Khách xem sản phẩm, khuyến mãi, đặt hàng trả tiền khi nhận hoặc chuyển khoản QR, theo dõi và hủy đơn.
- Cửa hàng quản lý sản phẩm, tồn kho, đơn hàng, khách hàng, nhân viên, xem báo cáo doanh thu.
- Nhiều người đặt cùng lúc vẫn không bán vượt tồn kho; đơn QR quá hạn tự hủy và hoàn kho.

## Cài và chạy

Cần Node.js 22.

```bash
npm ci
cp .dev.vars.example .dev.vars      # đặt JWT_SECRET (từ 32 ký tự)
npm run db:migrate:local
npm run db:seed:local
npm run dev
```

Mở http://127.0.0.1:8787.

## Cách dùng

- **Khách:** đăng nhập → chọn sản phẩm → giỏ hàng → đặt hàng → theo dõi hoặc hủy đơn ở **Theo dõi đơn hàng**.
- **Quản trị / nhân viên:** đăng nhập ở `/login.html` rồi vào `/admin/` → quản lý sản phẩm, đơn hàng (đổi trạng thái, xác nhận thanh toán), khách hàng, nhân viên, báo cáo.

## Kiểm thử

`npm test` (unit + tích hợp trên Worker và D1 cục bộ)

Tài liệu chi tiết: [docs/CHI_TIET.md](docs/CHI_TIET.md) · [QA_PORTFOLIO.md](QA_PORTFOLIO.md)
