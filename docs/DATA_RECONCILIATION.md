# Data Reconciliation – SQL Server → D1

Nguồn: `legacy-dotnet/QuanLySieuThiOnline_FULL_DATA.sql` (thời điểm tham chiếu `GETDATE()` = 2026-12-16 10:00 giờ Việt Nam), chuyển thành JSON bằng `legacy-sql-to-json.mjs` – cùng định dạng với `export-sqlserver.sql` cho database thật. **Database production SQL Server thật không được cung cấp**, nên bảng dưới đây đối soát dữ liệu của script; khi có bản export thật phải chạy lại đúng các lệnh này.

Phương pháp: số dòng, khóa chính thiếu/thừa, SHA-256 trên dòng chuẩn hóa (mọi cột trừ mật khẩu, sắp theo khóa chính), tổng tiền đối chiếu **trực tiếp với nguồn** (không qua bộ chuyển đổi), và xác minh PBKDF2 của từng tài khoản với mật khẩu nguồn.

## D1 local (Wrangler/Miniflare) – `reconcile.mjs`, 2026-12-16

| Bảng                    |          Nguồn | Đích | Thiếu | Thừa | Checksum | Tổng tiền           | Kết quả |
| ----------------------- | -------------: | ---: | ----: | ---: | -------- | ------------------- | ------- |
| KhachHang               |             10 |   10 |     0 |    0 | khớp     | —                   | PASS    |
| NhanVien                |              6 |    6 |     0 |    0 | khớp     | —                   | PASS    |
| TaiKhoan                |             17 |   17 |     0 |    0 | khớp     | —                   | PASS    |
| DiaChiGiaoHang          |             10 |   10 |     0 |    0 | khớp     | —                   | PASS    |
| LoaiSanPham             |             11 |   11 |     0 |    0 | khớp     | —                   | PASS    |
| NhaCungCap              |             33 |   33 |     0 |    0 | khớp     | —                   | PASS    |
| SanPham                 |             71 |   71 |     0 |    0 | khớp     | Gia=8.109.600đ      | PASS    |
| GioHang                 |              5 |    5 |     0 |    0 | khớp     | —                   | PASS    |
| ChiTietGioHang          |              8 |    8 |     0 |    0 | khớp     | —                   | PASS    |
| KhuyenMai               |              5 |    5 |     0 |    0 | khớp     | —                   | PASS    |
| DonHang                 |             15 |   15 |     0 |    0 | khớp     | TongTien=7.596.420đ | PASS    |
| LichSuDonHang           |             15 |   15 |     0 |    0 | khớp     | —                   | PASS    |
| ChiTietDonHang          |             43 |   43 |     0 |    0 | khớp     | DonGia=6.107.700đ   | PASS    |
| ThanhToan               |             15 |   15 |     0 |    0 | khớp     | —                   | PASS    |
| DanhGia                 |              5 |    5 |     0 |    0 | khớp     | —                   | PASS    |
| AdminCustomerStatus     |              5 |    5 |     0 |    0 | khớp     | —                   | PASS    |
| AdminEmployeePermission |              6 |    6 |     0 |    0 | khớp     | —                   | PASS    |
| OrderInventoryStatus    | 15 (15 suy ra) |   15 |     0 |    0 | khớp     | —                   | PASS    |
| ThongBao                |              5 |    5 |     0 |    0 | khớp     | —                   | PASS    |

Mật khẩu: 17/17 tài khoản xác minh đúng với mật khẩu nguồn; 0 mật khẩu dạng rõ trong D1.
Kết luận: PASS – không thiếu, không thừa, không lệch

## D1 remote `lynmart` (Cloudflare, 26584c30-…) – 2026-12-16

Đếm dòng và checksum tính ngay trên Cloudflare (qua API) so với manifest của bộ chuyển đổi: **19/19 bảng khớp số dòng và checksum, 0 mật khẩu dạng rõ.** Tổng `DonHang.TongTien` = 759.642.000 (1/100 đồng) = 7.596.420đ, bằng nguồn.

Ngoại lệ có chủ đích:

- `OrderInventoryStatus`: 15 dòng được **suy ra** (bản SQL Server không có bảng này trong script, API cũ tạo lúc chạy và suy luận "chỉ đơn QR đã trừ kho"); quy tắc giữ nguyên hành vi hoàn kho cũ.
- `TaiKhoan.Password` của `admin` trên remote được đặt **mật khẩu mạnh mới** thay cho `123456` của dữ liệu mẫu (đã báo chủ dự án); các tài khoản khác giữ mật khẩu cũ dưới dạng băm.
- Thời gian: giờ Việt Nam không múi giờ → UTC (trừ 7 giờ), hiển thị lại bằng giờ Việt Nam qua API.

## Kiểm tra bổ sung

| Kiểm tra                                                    | Kết quả                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| Orphan FK (25 quan hệ)                                      | 0 (bộ chuyển đổi dừng nếu có)                                        |
| Trùng khóa / unique (SĐT, email, mã KM, dòng giỏ, dòng đơn) | 0                                                                    |
| Số tiền > 2 chữ số thập phân                                | 0                                                                    |
| Tiếng Việt (NFC)                                            | giữ nguyên, so sánh trong checksum                                   |
| Chạy lại import trên DB đã có dữ liệu                       | bị PK chặn, không nhân đôi (import là thao tác một lần trên DB rỗng) |
