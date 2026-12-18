-- Export the production SQL Server database to the JSON format read by json-to-d1.mjs.
-- Run in SSMS / sqlcmd against QuanLySieuThiOnline, save the single result cell as export.json.
-- Times are exported as DATETIME text (Vietnam local time); money as DECIMAL text.
-- Keep the file private: it contains customer data and the legacy plaintext passwords.
SET NOCOUNT ON;
SELECT
  CONVERT(varchar(23), GETDATE(), 126) AS exportedAt,
  'Asia/Ho_Chi_Minh' AS timezone,
  JSON_QUERY((SELECT
    (SELECT * FROM KhachHang FOR JSON PATH, INCLUDE_NULL_VALUES) AS KhachHang,
    (SELECT * FROM NhanVien FOR JSON PATH, INCLUDE_NULL_VALUES) AS NhanVien,
    (SELECT Username, Password, Role, CONVERT(varchar(23), NgayTao, 126) AS NgayTao, MaKH, MaNV FROM TaiKhoan FOR JSON PATH, INCLUDE_NULL_VALUES) AS TaiKhoan,
    (SELECT * FROM DiaChiGiaoHang FOR JSON PATH, INCLUDE_NULL_VALUES) AS DiaChiGiaoHang,
    (SELECT * FROM LoaiSanPham FOR JSON PATH, INCLUDE_NULL_VALUES) AS LoaiSanPham,
    (SELECT * FROM NhaCungCap FOR JSON PATH, INCLUDE_NULL_VALUES) AS NhaCungCap,
    (SELECT MaSP, TenSP, CAST(Gia AS varchar(32)) AS Gia, SoLuongTon, TrangThai, HinhAnh, MoTa, MaLoai, MaNCC FROM SanPham FOR JSON PATH, INCLUDE_NULL_VALUES) AS SanPham,
    (SELECT * FROM GioHang FOR JSON PATH, INCLUDE_NULL_VALUES) AS GioHang,
    (SELECT * FROM ChiTietGioHang FOR JSON PATH, INCLUDE_NULL_VALUES) AS ChiTietGioHang,
    (SELECT MaKM, TenKM, MaCode, PhanTramGiam, CONVERT(varchar(23), NgayBatDau, 126) AS NgayBatDau, CONVERT(varchar(23), NgayKetThuc, 126) AS NgayKetThuc, SoLuong, TrangThai, MoTa FROM KhuyenMai FOR JSON PATH, INCLUDE_NULL_VALUES) AS KhuyenMai,
    (SELECT MaDH, MaKH, MaNV, CONVERT(varchar(23), NgayDat, 126) AS NgayDat, TrangThai, CAST(TongTien AS varchar(32)) AS TongTien, MaKM, MaDC, LoaiThanhToan, CONVERT(varchar(23), HanThanhToan, 126) AS HanThanhToan, LyDoHuy FROM DonHang FOR JSON PATH, INCLUDE_NULL_VALUES) AS DonHang,
    (SELECT MaLS, MaDH, TrangThai, CONVERT(varchar(23), ThoiGian, 126) AS ThoiGian, MaNV, GhiChu FROM LichSuDonHang FOR JSON PATH, INCLUDE_NULL_VALUES) AS LichSuDonHang,
    (SELECT MaCTDH, MaDH, MaSP, SoLuong, CAST(DonGia AS varchar(32)) AS DonGia FROM ChiTietDonHang FOR JSON PATH, INCLUDE_NULL_VALUES) AS ChiTietDonHang,
    (SELECT MaTT, MaDH, MaNV, PhuongThuc, TrangThai, CONVERT(varchar(23), NgayThanhToan, 126) AS NgayThanhToan FROM ThanhToan FOR JSON PATH, INCLUDE_NULL_VALUES) AS ThanhToan,
    (SELECT * FROM DanhGia FOR JSON PATH, INCLUDE_NULL_VALUES) AS DanhGia,
    (SELECT MaKH, IsLocked, Reason, CONVERT(varchar(23), UpdatedAt, 126) AS UpdatedAt FROM AdminCustomerStatus FOR JSON PATH, INCLUDE_NULL_VALUES) AS AdminCustomerStatus,
    (SELECT * FROM AdminEmployeePermission FOR JSON PATH, INCLUDE_NULL_VALUES) AS AdminEmployeePermission,
    (SELECT MaDH, StockDeducted, RestockedOnCancel, CONVERT(varchar(23), UpdatedAt, 126) AS UpdatedAt FROM OrderInventoryStatus FOR JSON PATH, INCLUDE_NULL_VALUES) AS OrderInventoryStatus,
    (SELECT MaTB, MaKH, MaDH, TieuDe, NoiDung, Loai, DaDoc, CONVERT(varchar(23), NgayTao, 126) AS NgayTao FROM ThongBao FOR JSON PATH, INCLUDE_NULL_VALUES) AS ThongBao
  FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)) AS tables
FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
