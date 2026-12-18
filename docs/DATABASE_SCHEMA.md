# Database – D1 `lynmart`

**Single Source of Truth:** production dùng duy nhất D1 `lynmart` (id `26584c30-d84a-49db-a251-63dfa050ff9e`, binding `DB`). Local/test dùng D1 local của Wrangler/Vitest. SQL Server cũ chỉ còn là nguồn để export, không ghi song song. Không có fallback sang nguồn cũ. `localStorage` của trình duyệt chỉ giữ token, hồ sơ hiển thị và giỏ của khách chưa đăng nhập (không có tính quyết định với backend).

Nguồn chuẩn cấu trúc: `migrations/0001_initial_schema.sql`. Quản trị: Cloudflare Dashboard → D1 → `lynmart` (Console), hoặc `npx wrangler d1 execute lynmart --remote --command "…"`. Không sửa tay trên production; mọi thay đổi qua migration mới.

## ERD

```mermaid
erDiagram
  KhachHang ||--o| TaiKhoan : "đăng nhập"
  NhanVien ||--o| TaiKhoan : "đăng nhập"
  KhachHang ||--o{ DiaChiGiaoHang : có
  KhachHang ||--o| GioHang : có
  GioHang ||--o{ ChiTietGioHang : chứa
  SanPham ||--o{ ChiTietGioHang : ""
  LoaiSanPham ||--o{ SanPham : ""
  NhaCungCap ||--o{ SanPham : ""
  KhachHang ||--o{ DonHang : đặt
  DiaChiGiaoHang ||--o{ DonHang : "giao tới"
  KhuyenMai ||--o{ DonHang : "áp dụng"
  NhanVien ||--o{ DonHang : "xử lý"
  DonHang ||--|{ ChiTietDonHang : gồm
  SanPham ||--o{ ChiTietDonHang : ""
  DonHang ||--o{ ThanhToan : ""
  DonHang ||--o{ LichSuDonHang : ""
  DonHang ||--o| OrderInventoryStatus : ""
  KhachHang ||--o{ ThongBao : ""
  KhachHang ||--o| AdminCustomerStatus : ""
  NhanVien ||--o| AdminEmployeePermission : ""
  KhachHang ||--o{ DanhGia : ""
  TaiKhoan ||--o{ PasswordReset : ""
```

## Từ điển dữ liệu (cột quan trọng)

| Bảng.Cột                            | Kiểu         | Ràng buộc / ý nghĩa                                               |
| ----------------------------------- | ------------ | ----------------------------------------------------------------- |
| KhachHang.SoDienThoai               | TEXT         | UNIQUE; trùng `TaiKhoan.Username` của khách                       |
| KhachHang.Email                     | TEXT         | UNIQUE không phân biệt hoa thường khi khác rỗng                   |
| TaiKhoan.Password                   | TEXT         | `pbkdf2-sha256$iter$salt$hash`, CHECK bắt buộc định dạng băm      |
| TaiKhoan.Role                       | TEXT         | Admin / KhachHang / NhanVien; CHECK khớp MaKH/MaNV như SQL Server |
| SanPham.Gia                         | INTEGER      | 1/100 đồng, ≥ 0                                                   |
| SanPham.SoLuongTon                  | INTEGER      | ≥ 0 (chốt chống bán vượt)                                         |
| SanPham.TrangThai                   | TEXT         | Còn hàng/Hết hàng, trigger đồng bộ khi tồn đổi                    |
| KhuyenMai.SoLuong                   | INTEGER NULL | lượt còn lại, NULL = không giới hạn, ≥ 0                          |
| KhuyenMai.NgayBatDau/NgayKetThuc    | TEXT         | ISO UTC                                                           |
| DonHang.TongTien                    | INTEGER      | 1/100 đồng                                                        |
| DonHang.TrangThai                   | TEXT         | 8 trạng thái, CHECK                                               |
| DonHang.HanThanhToan                | TEXT NULL    | hạn QR (UTC)                                                      |
| DonHang.OrderKey                    | TEXT UNIQUE  | khóa nội bộ để liên kết dòng con trong batch                      |
| DonHang.IdempotencyKey              | TEXT         | UNIQUE theo (MaKH, key)                                           |
| DonHang.GhiChuCapNhat, CapNhatToken | TEXT         | ghi chú cho trigger lịch sử, token nguyên tử                      |
| ChiTietDonHang.ThanhTien            | INTEGER      | cột sinh `SoLuong * DonGia` STORED                                |
| ThanhToan.TrangThai                 | TEXT         | Chưa thanh toán / Đã thanh toán / Đã hủy                          |
| ThanhToan.MaGiaoDich                | TEXT UNIQUE  | mã giao dịch ngân hàng, chống xác nhận lặp                        |
| OrderInventoryStatus                |              | StockDeducted, RestockedOnCancel (0/1)                            |
| PasswordReset.CodeHash              | TEXT         | SHA-256(phone:code); ExpiresAt, Attempts, UsedAt                  |
| LoginAttempt                        |              | đếm đăng nhập sai theo Username                                   |
| EmailOutbox                         |              | email chưa gửi được (pending/sent/failed)                         |

Thời gian: TEXT ISO 8601 UTC. Dữ liệu SQL Server (giờ Việt Nam, không múi giờ) được trừ 7 giờ khi chuyển.

## Index, trigger, view

- Index: `IX_DonHang_MaKH_NgayDat`, `IX_DonHang_NgayDat`, `IX_DonHang_TrangThai`, `IX_ThanhToan_MaDH`, `IX_LichSuDonHang_MaDH`, `IX_ThongBao_MaKH`, `IX_SanPham_MaLoai/MaNCC`, `IX_ChiTietDonHang_MaSP`, `IX_LoginAttempt_Username`, `IX_PasswordReset_Username`.
- `TRG_DonHang_LichSu`: ghi `LichSuDonHang` khi `TrangThai` đổi (thay `TRG_UpdateTrangThai` của SQL Server, bỏ việc ghi trùng từ code).
- `TRG_SanPham_TrangThaiTheoTon`: cập nhật Còn hàng/Hết hàng khi tồn kho đổi.
- `v_DonHangChiTiet`: như SQL Server.

## Khác biệt SQL Server → SQLite/D1 (đã xử lý)

| SQL Server                             | D1                                                      |
| -------------------------------------- | ------------------------------------------------------- |
| `IDENTITY`                             | `INTEGER PRIMARY KEY AUTOINCREMENT` (không tái dùng mã) |
| `DECIMAL(10,2)`                        | `INTEGER` 1/100 đồng                                    |
| `BIT`                                  | `INTEGER` + `CHECK IN (0,1)`                            |
| `DATETIME DEFAULT GETDATE()`           | `TEXT DEFAULT strftime('%Y-%m-%dT%H:%M:%fZ','now')`     |
| `AS (...) PERSISTED`                   | `GENERATED ALWAYS AS (...) STORED`                      |
| `CREATE TRIGGER … inserted`            | `AFTER UPDATE OF … WHEN OLD IS NOT NEW`                 |
| `IF OBJECT_ID … CREATE TABLE` lúc chạy | migration cố định                                       |
| `UNIQUE(Email)` với email rỗng         | unique index có điều kiện `WHERE Email <> ''`           |
| Transaction EF                         | D1 batch nguyên tử + CHECK + token                      |
