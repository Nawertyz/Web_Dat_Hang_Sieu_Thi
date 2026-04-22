USE master;
GO

IF DB_ID(N'QuanLySieuThiOnline') IS NOT NULL
BEGIN
    ALTER DATABASE QuanLySieuThiOnline SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE QuanLySieuThiOnline;
END
GO

CREATE DATABASE QuanLySieuThiOnline;
GO
USE QuanLySieuThiOnline;
GO

CREATE TABLE KhachHang (
    MaKH INT PRIMARY KEY IDENTITY,
    TenKH NVARCHAR(100) NOT NULL,
    SoDienThoai VARCHAR(15) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    DiaChi NVARCHAR(200) NOT NULL,
    CONSTRAINT UQ_KH_Email UNIQUE (Email),
    CONSTRAINT UQ_KH_SDT UNIQUE (SoDienThoai)
);

CREATE TABLE NhanVien (
    MaNV INT PRIMARY KEY IDENTITY,
    TenNV NVARCHAR(100) NOT NULL,
    SoDienThoai VARCHAR(15) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    CONSTRAINT UQ_NV_Email UNIQUE (Email),
    CONSTRAINT UQ_NV_SDT UNIQUE (SoDienThoai)
);

CREATE TABLE TaiKhoan (
    Username VARCHAR(50) PRIMARY KEY,
    Password VARCHAR(100) NOT NULL,
    Role NVARCHAR(20) NOT NULL,
    NgayTao DATETIME NOT NULL DEFAULT GETDATE(),
    MaKH INT NULL,
    MaNV INT NULL,
    FOREIGN KEY (MaKH) REFERENCES KhachHang(MaKH),
    FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
    CONSTRAINT CK_TaiKhoan_User CHECK (
        (Role = N'Admin' AND MaKH IS NULL AND MaNV IS NULL) OR
        (Role = N'KhachHang' AND MaKH IS NOT NULL AND MaNV IS NULL) OR
        (Role = N'NhanVien' AND MaKH IS NULL AND MaNV IS NOT NULL)
    ),
    CONSTRAINT CK_Role CHECK (Role IN (N'Admin', N'KhachHang', N'NhanVien'))
);

CREATE TABLE DiaChiGiaoHang (
    MaDC INT PRIMARY KEY IDENTITY,
    MaKH INT NOT NULL,
    DiaChi NVARCHAR(200) NOT NULL,
    GhiChu NVARCHAR(200) NULL,
    FOREIGN KEY (MaKH) REFERENCES KhachHang(MaKH)
);

CREATE TABLE LoaiSanPham (
    MaLoai INT PRIMARY KEY IDENTITY,
    TenLoai NVARCHAR(100) NOT NULL
);

CREATE TABLE NhaCungCap (
    MaNCC INT PRIMARY KEY IDENTITY,
    TenNCC NVARCHAR(100) NOT NULL,
    DiaChi NVARCHAR(200) NOT NULL,
    SoDienThoai VARCHAR(15) NOT NULL
);

CREATE TABLE SanPham (
    MaSP INT PRIMARY KEY IDENTITY,
    TenSP NVARCHAR(150) NOT NULL,
    Gia DECIMAL(10,2) NOT NULL,
    SoLuongTon INT NOT NULL,
    TrangThai NVARCHAR(50) NOT NULL DEFAULT N'Còn hàng',
    HinhAnh VARCHAR(255) NOT NULL,
    MoTa NVARCHAR(2000) NULL,
    MaLoai INT NOT NULL,
    MaNCC INT NOT NULL,
    FOREIGN KEY (MaLoai) REFERENCES LoaiSanPham(MaLoai),
    FOREIGN KEY (MaNCC) REFERENCES NhaCungCap(MaNCC),
    CONSTRAINT CK_SoLuongTon CHECK (SoLuongTon >= 0),
    CONSTRAINT CK_Gia CHECK (Gia >= 0),
    CONSTRAINT CK_TrangThai_SanPham CHECK (TrangThai IN (N'Còn hàng', N'Hết hàng'))
);

CREATE TABLE GioHang (
    MaGH INT PRIMARY KEY IDENTITY,
    MaKH INT NOT NULL,
    FOREIGN KEY (MaKH) REFERENCES KhachHang(MaKH),
    CONSTRAINT UQ_GioHang_MaKH UNIQUE (MaKH)
);

CREATE TABLE ChiTietGioHang (
    MaCTGH INT PRIMARY KEY IDENTITY,
    MaGH INT NOT NULL,
    MaSP INT NOT NULL,
    SoLuong INT NOT NULL,
    FOREIGN KEY (MaGH) REFERENCES GioHang(MaGH),
    FOREIGN KEY (MaSP) REFERENCES SanPham(MaSP),
    CONSTRAINT CK_SoLuong_GH CHECK (SoLuong > 0),
    CONSTRAINT UQ_GH_SP UNIQUE (MaGH, MaSP)
);

CREATE TABLE KhuyenMai (
    MaKM INT PRIMARY KEY IDENTITY,
    TenKM NVARCHAR(100) NOT NULL,
    MaCode NVARCHAR(50) NOT NULL,
    PhanTramGiam INT NOT NULL,
    NgayBatDau DATETIME NOT NULL,
    NgayKetThuc DATETIME NOT NULL,
    SoLuong INT NULL,
    TrangThai NVARCHAR(50) NOT NULL DEFAULT N'Hoạt động',
    MoTa NVARCHAR(300) NULL,
    CONSTRAINT UQ_KhuyenMai_Code UNIQUE (MaCode),
    CONSTRAINT CK_PhanTram CHECK (PhanTramGiam BETWEEN 0 AND 100),
    CONSTRAINT CK_NgayKM CHECK (NgayKetThuc >= NgayBatDau),
    CONSTRAINT CK_TrangThai_KM CHECK (TrangThai IN (N'Hoạt động', N'Hết hạn', N'Tạm khóa'))
);

CREATE TABLE DonHang (
    MaDH INT PRIMARY KEY IDENTITY,
    MaKH INT NOT NULL,
    MaNV INT NULL,
    NgayDat DATETIME NOT NULL DEFAULT GETDATE(),
    TrangThai NVARCHAR(50) NOT NULL DEFAULT N'Chờ xác nhận',
    TongTien DECIMAL(12,2) NOT NULL DEFAULT 0,
    MaKM INT NULL,
    MaDC INT NOT NULL,
    LoaiThanhToan NVARCHAR(50) NOT NULL DEFAULT N'COD',
    HanThanhToan DATETIME NULL,
    LyDoHuy NVARCHAR(500) NULL,
    FOREIGN KEY (MaKH) REFERENCES KhachHang(MaKH),
    FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
    FOREIGN KEY (MaKM) REFERENCES KhuyenMai(MaKM),
    FOREIGN KEY (MaDC) REFERENCES DiaChiGiaoHang(MaDC),
    CONSTRAINT CK_TongTien CHECK (TongTien >= 0),
    CONSTRAINT CK_TrangThai_DonHang CHECK (
        TrangThai IN (
            N'Chờ xác nhận',
            N'Đã xác nhận',
            N'Đang chuẩn bị',
            N'Đang giao',
            N'Đã giao',
            N'Chờ thanh toán QR',
            N'Hết hạn thanh toán',
            N'Đã hủy'
        )
    ),
    CONSTRAINT CK_LoaiThanhToan_DonHang CHECK (
        LoaiThanhToan IN (N'COD', N'Chuyển khoản', N'QR', N'Momo', N'VNPay')
    )
);

CREATE TABLE LichSuDonHang (
    MaLS INT PRIMARY KEY IDENTITY,
    MaDH INT NOT NULL,
    TrangThai NVARCHAR(50) NOT NULL,
    ThoiGian DATETIME NOT NULL DEFAULT GETDATE(),
    MaNV INT NULL,
    GhiChu NVARCHAR(500) NULL,
    FOREIGN KEY (MaDH) REFERENCES DonHang(MaDH),
    FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
    CONSTRAINT CK_TrangThai_LichSu CHECK (
        TrangThai IN (
            N'Chờ xác nhận',
            N'Đã xác nhận',
            N'Đang chuẩn bị',
            N'Đang giao',
            N'Đã giao',
            N'Chờ thanh toán QR',
            N'Hết hạn thanh toán',
            N'Đã hủy'
        )
    )
);

CREATE TABLE ChiTietDonHang (
    MaCTDH INT PRIMARY KEY IDENTITY,
    MaDH INT NOT NULL,
    MaSP INT NOT NULL,
    SoLuong INT NOT NULL,
    DonGia DECIMAL(10,2) NOT NULL,
    ThanhTien AS (SoLuong * DonGia) PERSISTED,
    FOREIGN KEY (MaDH) REFERENCES DonHang(MaDH),
    FOREIGN KEY (MaSP) REFERENCES SanPham(MaSP),
    CONSTRAINT CK_SoLuong CHECK (SoLuong > 0),
    CONSTRAINT UQ_DH_SP UNIQUE (MaDH, MaSP)
);

CREATE TABLE ThanhToan (
    MaTT INT PRIMARY KEY IDENTITY,
    MaDH INT NOT NULL,
    MaNV INT NULL,
    PhuongThuc NVARCHAR(50) NOT NULL,
    TrangThai NVARCHAR(50) NOT NULL DEFAULT N'Chưa thanh toán',
    NgayThanhToan DATETIME NULL,
    FOREIGN KEY (MaDH) REFERENCES DonHang(MaDH),
    FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
    CONSTRAINT CK_TrangThai_ThanhToan CHECK (TrangThai IN (N'Chưa thanh toán', N'Đã thanh toán')),
    CONSTRAINT CK_PhuongThuc CHECK (PhuongThuc IN (N'COD', N'Chuyển khoản', N'QR', N'Momo', N'VNPay')),
    CONSTRAINT CK_NgayThanhToan CHECK (
        (TrangThai = N'Đã thanh toán' AND NgayThanhToan IS NOT NULL) OR
        (TrangThai = N'Chưa thanh toán')
    )
);

CREATE TABLE DanhGia (
    MaDG INT PRIMARY KEY IDENTITY,
    MaKH INT NOT NULL,
    MaSP INT NOT NULL,
    SoSao INT NOT NULL,
    NoiDung NVARCHAR(300) NULL,
    FOREIGN KEY (MaKH) REFERENCES KhachHang(MaKH),
    FOREIGN KEY (MaSP) REFERENCES SanPham(MaSP),
    CONSTRAINT CK_SoSao CHECK (SoSao BETWEEN 1 AND 5),
    CONSTRAINT UQ_KH_SP UNIQUE (MaKH, MaSP)
);

CREATE TABLE AdminCustomerStatus (
    MaKH INT NOT NULL PRIMARY KEY,
    IsLocked BIT NOT NULL DEFAULT 0,
    Reason NVARCHAR(500) NULL,
    UpdatedAt DATETIME NULL,
    FOREIGN KEY (MaKH) REFERENCES KhachHang(MaKH)
);

CREATE TABLE AdminEmployeePermission (
    MaNV INT NOT NULL PRIMARY KEY,
    IsLocked BIT NOT NULL DEFAULT 0,
    CanManageProducts BIT NOT NULL DEFAULT 1,
    CanManageOrders BIT NOT NULL DEFAULT 1,
    CanManageCustomers BIT NOT NULL DEFAULT 1,
    CanViewReports BIT NOT NULL DEFAULT 1,
    CanManageEmployees BIT NOT NULL DEFAULT 0,
    FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV)
);

CREATE TABLE ThongBao (
    MaTB INT PRIMARY KEY IDENTITY,
    MaKH INT NOT NULL,
    MaDH INT NULL,
    TieuDe NVARCHAR(200) NOT NULL,
    NoiDung NVARCHAR(1000) NOT NULL,
    Loai NVARCHAR(50) NOT NULL,
    DaDoc BIT NOT NULL DEFAULT 0,
    NgayTao DATETIME NOT NULL DEFAULT GETDATE(),
    FOREIGN KEY (MaKH) REFERENCES KhachHang(MaKH),
    FOREIGN KEY (MaDH) REFERENCES DonHang(MaDH)
);
GO

INSERT INTO KhachHang (TenKH, SoDienThoai, Email, DiaChi) VALUES
(N'Nguyễn Văn Long', '0901111111', 'long@gmail.com', N'Hà Nội'),
(N'Trần Thị Linh', '0902222222', 'linh@gmail.com', N'Hải Phòng'),
(N'Phạm Thu Trang', '0903333333', 'trang@gmail.com', N'Đà Nẵng'),
(N'Lê Quốc Bảo', '0904444444', 'bao@gmail.com', N'TP.HCM'),
(N'Võ Minh Khang', '0905555555', 'khang@gmail.com', N'Cần Thơ'),
(N'Đỗ Ngọc Ánh', '0906666666', 'anh@gmail.com', N'Nghệ An'),
(N'Bùi Gia Hân', '0907777777', 'han@gmail.com', N'Bình Dương'),
(N'Ngô Thành Đạt', '0908888888', 'dat@gmail.com', N'Biên Hòa'),
(N'Hoàng Mỹ Tiên', '0909999999', 'tien@gmail.com', N'Huế'),
(N'Phan Nhật Nam', '0910000000', 'nam@gmail.com', N'Quảng Ninh');

INSERT INTO NhanVien (TenNV, SoDienThoai, Email) VALUES
(N'Lê Văn Quang', '0901000003', 'nv1@gmail.com'),
(N'Phạm Minh Anh', '0901000004', 'nv2@gmail.com'),
(N'Trịnh Hải Yến', '0901000005', 'nv3@gmail.com'),
(N'Nguyễn Đức Huy', '0901000006', 'nv4@gmail.com'),
(N'Đặng Khánh Vy', '0901000007', 'nv5@gmail.com'),
(N'Vũ Minh Khoa', '0901000008', 'nv6@gmail.com');

INSERT INTO TaiKhoan (Username, Password, Role, NgayTao, MaKH, MaNV) VALUES
('0901000003', '123456', N'NhanVien', DATEADD(DAY,-40,GETDATE()), NULL, 1),
('0901000004', '123456', N'NhanVien', DATEADD(DAY,-35,GETDATE()), NULL, 2),
('0901000005', '123456', N'NhanVien', DATEADD(DAY,-30,GETDATE()), NULL, 3),
('0901000006', '123456', N'NhanVien', DATEADD(DAY,-25,GETDATE()), NULL, 4),
('0901000007', '123456', N'NhanVien', DATEADD(DAY,-20,GETDATE()), NULL, 5),
('0901000008', '123456', N'NhanVien', DATEADD(DAY,-15,GETDATE()), NULL, 6),
('0901111111', '123456', N'KhachHang', DATEADD(DAY,-60,GETDATE()), 1, NULL),
('0902222222', '123456', N'KhachHang', DATEADD(DAY,-58,GETDATE()), 2, NULL),
('0903333333', '123456', N'KhachHang', DATEADD(DAY,-55,GETDATE()), 3, NULL),
('0904444444', '123456', N'KhachHang', DATEADD(DAY,-52,GETDATE()), 4, NULL),
('0905555555', '123456', N'KhachHang', DATEADD(DAY,-49,GETDATE()), 5, NULL),
('0906666666', '123456', N'KhachHang', DATEADD(DAY,-46,GETDATE()), 6, NULL),
('0907777777', '123456', N'KhachHang', DATEADD(DAY,-43,GETDATE()), 7, NULL),
('0908888888', '123456', N'KhachHang', DATEADD(DAY,-40,GETDATE()), 8, NULL),
('0909999999', '123456', N'KhachHang', DATEADD(DAY,-37,GETDATE()), 9, NULL),
('0910000000', '123456', N'KhachHang', DATEADD(DAY,-34,GETDATE()), 10, NULL),
('admin', '123456', N'Admin', DATEADD(DAY,-90,GETDATE()), NULL, NULL);

INSERT INTO DiaChiGiaoHang (MaKH, DiaChi, GhiChu) VALUES
(1, N'Hà Nội - Cầu Giấy', N'Nhà riêng'),
(2, N'Hải Phòng - Lê Chân', N'Văn phòng'),
(3, N'Đà Nẵng - Hải Châu', N'Nhà riêng'),
(4, N'TP.HCM - Quận 1', N'Công ty'),
(5, N'Cần Thơ - Ninh Kiều', N'Nhà riêng'),
(6, N'Nghệ An - Vinh', N'Gọi trước khi giao'),
(7, N'Bình Dương - Thủ Dầu Một', N'Nhà riêng'),
(8, N'Biên Hòa - Đồng Nai', N'Bảo vệ nhận giúp'),
(9, N'Huế - Phú Hội', N'Giao giờ hành chính'),
(10, N'Quảng Ninh - Hạ Long', N'Nhà riêng');

INSERT INTO LoaiSanPham (TenLoai) VALUES
(N'Sữa các loại'),
(N'Rau - Củ - Trái Cây'),
(N'Hóa Phẩm - Tẩy rửa'),
(N'Chăm Sóc Cá Nhân'),
(N'Thực phẩm Đông Mát'),
(N'Bánh Kẹo'),
(N'Đồ Uống'),
(N'Thực Phẩm Ăn Liền'),
(N'Gia Vị'),
(N'Chăm sóc bé'),
(N'Đồ Gia Dụng');

INSERT INTO NhaCungCap (TenNCC, DiaChi, SoDienThoai) VALUES
(N'Vinamilk', N'HCM', '0901000001'), (N'TH True Milk', N'HCM', '0901000002'), (N'Nestlé', N'HCM', '0901000003'),
(N'Đà Lạt GAP', N'Việt Nam', '0901000004'), (N'VietGAP', N'Việt Nam', '0901000005'), (N'WinEco', N'Việt Nam', '0901000006'),
(N'Sunlight', N'Việt Nam', '0901000007'), (N'Omo', N'Việt Nam', '0901000008'), (N'Vim', N'Việt Nam', '0901000009'),
(N'Dove', N'Việt Nam', '0901000010'), (N'Closeup', N'Việt Nam', '0901000011'), (N'Downy', N'Việt Nam', '0901000012'),
(N'CP', N'Việt Nam', '0901000013'), (N'Meat Deli', N'Việt Nam', '0901000014'), (N'Bibigo', N'Việt Nam', '0901000015'),
(N'Cosy', N'Việt Nam', '0901000016'), (N'KinhDo', N'Việt Nam', '0901000017'), (N'Orion', N'Việt Nam', '0901000018'),
(N'Heineken', N'Việt Nam', '0901000019'), (N'Cocacola', N'Việt Nam', '0901000020'), (N'TeaPlus', N'Việt Nam', '0901000021'),
(N'Omachi', N'Việt Nam', '0901000022'), (N'Vifon', N'Việt Nam', '0901000023'), (N'Gấu Đỏ', N'Việt Nam', '0901000024'),
(N'Simply', N'Việt Nam', '0901000025'), (N'Ajinomoto', N'Việt Nam', '0901000026'), (N'Cholimex', N'Việt Nam', '0901000027'),
(N'Pigeon', N'Việt Nam', '0901000028'), (N'Bobby', N'Việt Nam', '0901000029'), (N'Colgate', N'Việt Nam', '0901000030'),
(N'Lock&Lock', N'Việt Nam', '0901000031'), (N'Elmich', N'Việt Nam', '0901000032'), (N'Sunhouse', N'Việt Nam', '0901000033');

INSERT INTO SanPham (TenSP, Gia, SoLuongTon, TrangThai, HinhAnh, MoTa, MaLoai, MaNCC) VALUES
(N'Sữa chua hương dưa gang Probi', 21700, 120, N'Còn hàng', 'sua_probi.jpg', N'Lốc 4 hộp, bổ sung lợi khuẩn, vị dưa gang dễ uống, phù hợp dùng lạnh mỗi ngày.', 1, 1),
(N'Sữa chua Topkid hương cam', 27500, 98, N'Còn hàng', 'sua_topkid.jpg', N'Lốc 4 hộp dành cho trẻ em, bổ sung canxi, vitamin D, hương cam thơm dịu.', 1, 2),
(N'Sữa Nestle Milo', 56900, 88, N'Còn hàng', 'milo.jpg', N'Lốc sữa lúa mạch giàu năng lượng, vị cacao đậm, phù hợp bữa sáng.', 1, 3),
(N'Cà chua Đà Lạt GAP', 20000, 55, N'Còn hàng', 'ca_chua.jpg', N'Rau củ tươi sạch chuẩn GAP, thích hợp salad, nấu canh và làm sốt.', 2, 4),
(N'Ngô VietGAP', 18000, 44, N'Còn hàng', 'ngo.jpg', N'Bắp ngọt tươi, đóng gói 2 trái, thích hợp luộc hoặc nấu súp.', 2, 5),
(N'Cần tây lớn WinEco', 25000, 25, N'Còn hàng', 'cantay.jpg', N'Bó cần tây tươi, giòn, thích hợp ép nước hoặc xào cùng thịt bò.', 2, 6),
(N'Nước rửa chén Sunlight quế và bồ hòn', 45000, 75, N'Còn hàng', 'sunlight.jpg', N'Chai 750ml, làm sạch dầu mỡ, hương quế và bồ hòn dịu nhẹ cho da tay.', 3, 7),
(N'Nước Giặt OMO Matic', 250000, 36, N'Còn hàng', 'omo.jpg', N'Túi 3.6kg dùng cho máy giặt, đánh bật vết bẩn, lưu hương bền lâu.', 3, 8),
(N'Nước tẩy Vim trắng sáng hương chanh sả', 35000, 61, N'Còn hàng', 'vim.jpg', N'Chai 880ml, làm sạch toilet và bề mặt nhà tắm, mùi chanh sả dễ chịu.', 3, 9),
(N'Sữa tắm Dove dưỡng ẩm', 70000, 66, N'Còn hàng', 'dove.jpg', N'Chai 530g, dưỡng ẩm sâu, phù hợp da khô, mùi hương nhẹ.', 4, 10),
(N'Kem đánh răng Closeup dầu quất', 30000, 80, N'Còn hàng', 'closeup.jpg', N'Tuýp 180g, thơm mát hơi thở, hỗ trợ làm sạch mảng bám.', 4, 11),
(N'Nước xả Downy đam mê', 120000, 49, N'Còn hàng', 'downy.jpg', N'Can 2L, lưu hương bền lâu, giúp quần áo mềm mại.', 4, 12),
(N'Xúc xích CP Vealz', 40000, 52, N'Còn hàng', 'xuc_xich.jpg', N'Gói xúc xích tiện lợi, thích hợp chiên, nướng hoặc ăn kèm mì.', 5, 13),
(N'Giò lụa lá chuối thượng hạng Meat Deli', 90000, 24, N'Còn hàng', 'giolua.jpg', N'Đòn 500g, thịt heo tươi, đóng gói vệ sinh an toàn thực phẩm.', 5, 14),
(N'Bánh Mandu nhân thịt và bắp Bibigo', 75000, 33, N'Còn hàng', 'mandu.jpg', N'Gói 525g, há cảo Hàn Quốc đông lạnh, chế biến bằng hấp hoặc áp chảo.', 5, 15),
(N'Bánh quy Cosy Marie sữa', 50000, 79, N'Còn hàng', 'cosy.jpg', N'Hộp bánh quy giòn vị sữa, phù hợp ăn vặt và dùng với trà.', 6, 16),
(N'Bánh AFC Kinh Đô lúa mì', 90000, 43, N'Còn hàng', 'afc.jpg', N'Bánh cracker dinh dưỡng, vị lúa mì, gói lớn tiện dùng gia đình.', 6, 17),
(N'Bánh Chocopie Orion hộp', 78000, 57, N'Còn hàng', 'chocopie.jpg', N'Hộp 12 cái, bánh phủ socola kẹp marshmallow mềm xốp.', 6, 18),
(N'Bia Heineken Silver lon', 20000, 95, N'Còn hàng', 'heineken.jpg', N'Lon 330ml, vị nhẹ, uống lạnh ngon hơn.', 7, 19),
(N'Nước giải khát Coca Cola Light', 10000, 130, N'Còn hàng', 'coca.jpg', N'Lon 320ml không đường, phù hợp dùng lạnh.', 7, 20),
(N'TEA+ Trà olong Green tea', 12000, 112, N'Còn hàng', 'tea_plus.jpg', N'Chai 455ml, trà olong ít ngọt, giải khát tiện lợi.', 7, 21),
(N'Mì Omachi Special bò xốt vang', 8000, 140, N'Còn hàng', 'omachi.jpg', N'Gói mì khoai tây vị bò xốt vang đậm đà.', 8, 22),
(N'Mì chay Vifon rau nấm', 6000, 150, N'Còn hàng', 'vifon.jpg', N'Gói mì chay vị rau nấm, phù hợp bữa ăn nhanh.', 8, 23),
(N'Cháo Gấu Đỏ gà', 5000, 145, N'Còn hàng', 'gau_do.jpg', N'Ly cháo tiện lợi, vị gà, chế biến nhanh trong vài phút.', 8, 24),
(N'Dầu gạo lứt Simply', 55000, 64, N'Còn hàng', 'simply.jpg', N'Chai dầu ăn 1L, thích hợp chiên xào hằng ngày.', 9, 25),
(N'Bột ngọt Ajinomoto', 40000, 77, N'Còn hàng', 'Ajinomoto.jpg', N'Gói 454g, gia vị nêm nếm phổ biến cho món ăn gia đình.', 9, 26),
(N'Tương ớt Cholimex', 18000, 90, N'Còn hàng', 'cholimex.jpg', N'Chai 270g, vị cay nhẹ, dùng kèm món chiên nướng.', 9, 27),
(N'Sữa tắm gội baby Pigeon Jojoba', 120000, 32, N'Còn hàng', 'pigeon.jpg', N'Chai 700ml cho bé, dịu nhẹ, không cay mắt.', 10, 28),
(N'Tã quần Bobby', 30000, 70, N'Còn hàng', 'bobby.jpg', N'Gói tã quần mềm mại, thấm hút tốt cho bé.', 10, 29),
(N'Bàn chải Colgate trẻ em Minion', 35000, 65, N'Còn hàng', 'colgate.jpg', N'Bàn chải lông mềm cho trẻ em, tay cầm dễ cầm nắm.', 10, 30),
(N'Bếp điện hồng ngoại Lock&Lock', 1500000, 12, N'Còn hàng', 'bep_dien.jpg', N'Bếp điện công suất mạnh, mặt kính chịu nhiệt, dễ vệ sinh.', 11, 31),
(N'Chảo không dính Elmich', 450000, 18, N'Còn hàng', 'chao_elmich.jpg', N'Chảo 26cm phủ chống dính, dùng được bếp từ.', 11, 32),
(N'Bộ lau nhà Sunhouse', 650000, 20, N'Còn hàng', 'bolaunha.jpg', N'Bộ lau xoay thông minh, tiện lợi cho gia đình.', 11, 33),
(N'Sữa tươi tiệt trùng Vinamilk ít đường 1L', 38000, 96, N'Còn hàng', 'vinamilk_1l.jpg', N'Hộp 1 lít, giàu canxi, vị ít đường, phù hợp cả gia đình.', 1, 1),
(N'Táo Envy New Zealand hộp 1kg', 89000, 40, N'Còn hàng', 'tao_envy.jpg', N'Táo nhập khẩu giòn ngọt, đóng hộp 1kg, bảo quản mát.', 2, 5),
(N'Nước lau sàn Sunlight hương hoa thiên nhiên', 69000, 58, N'Còn hàng', 'nuoc_lau_san.jpg', N'Chai 1kg, khử mùi, làm sạch sàn nhà, lưu hương dễ chịu.', 3, 7),
(N'Khăn giấy ướt em bé Bobby Care 100 tờ', 32000, 72, N'Còn hàng', 'khan_uot_bobby.jpg', N'Khăn ướt không cồn, dịu nhẹ cho da bé, gói 100 tờ.', 10, 29),
(N'Nồi inox 3 đáy Elmich 20cm', 520000, 16, N'Còn hàng', 'noi_inox_elmich.jpg', N'Nồi inox bền đẹp, truyền nhiệt đều, dùng được bếp từ.', 11, 32),


(N'Sữa tươi Vinamilk không đường 180ml lốc 4', 33500, 92, N'Còn hàng', 'sua_topkid.jpg', N'Lốc 4 hộp sữa tươi không đường, tiện dùng mỗi ngày.', 1, 1),
(N'Sữa hạt TH true NUT óc chó 180ml lốc 4', 42000, 70, N'Còn hàng', 'milo.jpg', N'Sữa hạt vị óc chó thơm béo, đóng lốc tiện lợi.', 1, 2),
(N'Sữa đặc có đường Nestlé lon 380g', 31000, 85, N'Còn hàng', 'sua_probi.jpg', N'Sữa đặc dùng pha cà phê, làm bánh hoặc nấu ăn.', 1, 3),
(N'Dưa leo VietGAP túi 500g', 19000, 54, N'Còn hàng', 'cantay.jpg', N'Dưa leo tươi giòn, phù hợp ăn sống và làm salad.', 2, 5),
(N'Cà rốt Đà Lạt túi 500g', 22000, 48, N'Còn hàng', 'ca_chua.jpg', N'Cà rốt tươi sạch, thích hợp nấu canh và ép nước.', 2, 4),
(N'Xà lách lolo xanh WinEco 300g', 24000, 36, N'Còn hàng', 'ngo.jpg', N'Rau xà lách tươi, đóng gói sạch, dùng cho salad.', 2, 6),
(N'Nước lau kính Sunlight 600ml', 39000, 42, N'Còn hàng', 'sunlight.jpg', N'Làm sạch mặt kính, ít bám vệt, mùi hương dễ chịu.', 3, 7),
(N'Bột giặt OMO Comfort tinh dầu thơm 2.7kg', 179000, 28, N'Còn hàng', 'omo.jpg', N'Bột giặt thơm lâu, sạch sâu, tiện dùng gia đình.', 3, 8),
(N'Nước tẩy bồn cầu Vim 900ml diệt khuẩn', 36000, 58, N'Còn hàng', 'vim.jpg', N'Tẩy sạch vết bẩn cứng đầu, khử mùi hiệu quả.', 3, 9),
(N'Dầu gội Dove phục hồi hư tổn 650g', 145000, 31, N'Còn hàng', 'dove.jpg', N'Dầu gội dưỡng tóc mềm mượt, phù hợp tóc khô xơ.', 4, 10),
(N'Kem đánh răng Closeup bạc hà 230g', 36000, 77, N'Còn hàng', 'closeup.jpg', N'Hương bạc hà mát lạnh, hỗ trợ hơi thở thơm mát.', 4, 11),
(N'Nước xả Downy huyền bí 1.8L', 109000, 40, N'Còn hàng', 'downy.jpg', N'Nước xả lưu hương lâu, cho quần áo mềm mại.', 4, 12),
(N'Ba rọi heo Meat Deli khay 500g', 129000, 18, N'Còn hàng', 'giolua.jpg', N'Thịt ba rọi mát, đóng khay tiện chế biến.', 5, 14),
(N'Cá viên CP gói 500g', 52000, 34, N'Còn hàng', 'xuc_xich.jpg', N'Cá viên đông mát tiện lợi, phù hợp chiên hoặc nấu lẩu.', 5, 13),
(N'Há cảo Bibigo kim chi 385g', 69000, 29, N'Còn hàng', 'mandu.jpg', N'Há cảo nhân kim chi, vị đậm đà chuẩn Hàn.', 5, 15),
(N'Bánh Cosy bơ sữa hộp 312g', 54000, 62, N'Còn hàng', 'cosy.jpg', N'Bánh quy giòn xốp hương bơ sữa, dùng với trà.', 6, 16),
(N'Bánh AFC rau cải 200g', 28000, 68, N'Còn hàng', 'afc.jpg', N'Bánh cracker bổ sung chất xơ, vị rau cải.', 6, 17),
(N'Bánh Chocopie cacao hộp 6 cái', 46000, 74, N'Còn hàng', 'chocopie.jpg', N'Bánh phủ socola nhân marshmallow mềm.', 6, 18),
(N'Nước ngọt Coca Cola Original 1.5L', 21000, 96, N'Còn hàng', 'coca.jpg', N'Chai lớn tiện dùng cho gia đình và tiệc nhỏ.', 7, 20),
(N'Trà TEA+ mật ong chanh 455ml', 12000, 84, N'Còn hàng', 'tea_plus.jpg', N'Trà đóng chai vị mật ong chanh thanh mát.', 7, 21),
(N'Bia Heineken Silver thùng 24 lon', 465000, 14, N'Còn hàng', 'heineken.jpg', N'Thùng bia 24 lon tiện cho tiệc và biếu tặng.', 7, 19),
(N'Mì Omachi xốt spaghetti gói', 9500, 132, N'Còn hàng', 'omachi.jpg', N'Mì khoai tây vị spaghetti mới lạ, đậm đà.', 8, 22),
(N'Mì ly Vifon bò hầm 65g', 12500, 120, N'Còn hàng', 'vifon.jpg', N'Mì ly tiện lợi, phù hợp bữa ăn nhanh.', 8, 23),
(N'Cháo Gấu Đỏ thịt bằm 50g', 6000, 118, N'Còn hàng', 'gau_do.jpg', N'Cháo ly ăn liền vị thịt bằm, chế biến nhanh.', 8, 24),
(N'Dầu ăn Simply đậu nành 1L', 58000, 52, N'Còn hàng', 'simply.jpg', N'Dầu ăn tinh luyện dùng cho chiên xào hằng ngày.', 9, 25),
(N'Hạt nêm Ajinomoto thịt thăn xương ống 400g', 43000, 60, N'Còn hàng', 'Ajinomoto.jpg', N'Hạt nêm đậm vị, tiện nêm nếm món canh và kho.', 9, 26),
(N'Tương cà Cholimex chai 270g', 18000, 72, N'Còn hàng', 'cholimex.jpg', N'Tương cà chua vị dịu, dùng kèm món chiên nướng.', 9, 27),
(N'Tã dán Bobby Newborn gói nhỏ', 79000, 26, N'Còn hàng', 'bobby.jpg', N'Tã dán mềm mại dành cho bé sơ sinh.', 10, 29),
(N'Nước giặt xả Pigeon cho bé 1L', 115000, 22, N'Còn hàng', 'pigeon.jpg', N'Nước giặt chuyên dụng cho quần áo trẻ nhỏ.', 10, 28),
(N'Kem đánh răng Colgate trẻ em 80g', 38000, 38, N'Còn hàng', 'colgate.jpg', N'Kem đánh răng dịu nhẹ cho bé, hương trái cây.', 10, 30),
(N'Nồi inox Elmich 24cm có nắp', 590000, 10, N'Còn hàng', 'noi_inox_elmich.jpg', N'Nồi inox 3 đáy bền đẹp, dùng cho bếp từ.', 11, 32),
(N'Bình giữ nhiệt Lock&Lock 500ml', 280000, 19, N'Còn hàng', 'bep_dien.jpg', N'Bình giữ nhiệt nhỏ gọn, giữ nóng lạnh nhiều giờ.', 11, 31),
(N'Giá phơi đồ Sunhouse gấp gọn', 420000, 15, N'Còn hàng', 'bolaunha.jpg', N'Giá phơi tiện lợi, chắc chắn, phù hợp căn hộ.', 11, 33);

INSERT INTO GioHang (MaKH) VALUES (1),(2),(3),(4),(5);

INSERT INTO ChiTietGioHang (MaGH, MaSP, SoLuong) VALUES
(1,1,2),(1,20,6),(2,8,1),(2,31,1),(3,3,2),(3,16,1),(4,22,5),(5,29,3);

INSERT INTO KhuyenMai (TenKM, MaCode, PhanTramGiam, NgayBatDau, NgayKetThuc, SoLuong, TrangThai, MoTa) VALUES
(N'Giảm 10%', 'GIAM10', 10, DATEADD(DAY,-60,GETDATE()), DATEADD(DAY,60,GETDATE()), 100, N'Hoạt động', N'Áp dụng cho mọi đơn từ 100.000đ'),
(N'Giảm 15%', 'GIAM15', 15, DATEADD(DAY,-30,GETDATE()), DATEADD(DAY,30,GETDATE()), 80, N'Hoạt động', N'Khuyến mãi giữa tháng'),
(N'Giảm 20%', 'GIAM20', 20, DATEADD(DAY,-15,GETDATE()), DATEADD(DAY,15,GETDATE()), 50, N'Hoạt động', N'Ưu đãi khách hàng thân thiết'),
(N'Freeship nội thành', 'SHIP5', 5, DATEADD(DAY,-10,GETDATE()), DATEADD(DAY,20,GETDATE()), 120, N'Hoạt động', N'Hỗ trợ giảm chi phí đơn nội thành'),
(N'Chào khách mới', 'HELLO2026', 12, DATEADD(DAY,-5,GETDATE()), DATEADD(DAY,45,GETDATE()), 200, N'Hoạt động', N'Dành cho khách hàng mới');

INSERT INTO DonHang (MaKH, MaNV, NgayDat, TrangThai, TongTien, MaKM, MaDC, LoaiThanhToan, HanThanhToan, LyDoHuy) VALUES
(1,1,DATEADD(DAY,-20,GETDATE()),N'Đã giao',0,1,1,N'COD',NULL,NULL),
(2,2,DATEADD(DAY,-18,GETDATE()),N'Đang giao',0,2,2,N'Momo',NULL,NULL),
(3,3,DATEADD(DAY,-16,GETDATE()),N'Đã xác nhận',0,NULL,3,N'COD',NULL,NULL),
(4,4,DATEADD(DAY,-14,GETDATE()),N'Đã hủy',0,NULL,4,N'COD',NULL,N'Khách hẹn giao nhiều lần nhưng không nhận'),
(5,5,DATEADD(DAY,-12,GETDATE()),N'Đã giao',0,1,5,N'Chuyển khoản',NULL,NULL),
(6,1,DATEADD(DAY,-10,GETDATE()),N'Đang chuẩn bị',0,3,6,N'COD',NULL,NULL),
(7,2,DATEADD(DAY,-9,GETDATE()),N'Chờ xác nhận',0,NULL,7,N'COD',NULL,NULL),
(8,3,DATEADD(DAY,-8,GETDATE()),N'Đang giao',0,2,8,N'VNPay',NULL,NULL),
(9,4,DATEADD(DAY,-7,GETDATE()),N'Đã giao',0,NULL,9,N'Momo',NULL,NULL),
(10,5,DATEADD(DAY,-6,GETDATE()),N'Đã xác nhận',0,1,10,N'COD',NULL,NULL),
(1,1,DATEADD(DAY,-5,GETDATE()),N'Đã giao',0,NULL,1,N'Momo',NULL,NULL),
(2,2,DATEADD(DAY,-4,GETDATE()),N'Chờ thanh toán QR',0,3,2,N'QR',DATEADD(MINUTE,10,DATEADD(DAY,-4,GETDATE())),NULL),
(3,3,DATEADD(DAY,-3,GETDATE()),N'Chờ xác nhận',0,NULL,3,N'COD',NULL,NULL),
(4,4,DATEADD(DAY,-2,GETDATE()),N'Đang chuẩn bị',0,2,4,N'COD',NULL,NULL),
(5,5,DATEADD(DAY,-1,GETDATE()),N'Đã xác nhận',0,NULL,5,N'Chuyển khoản',NULL,NULL);

INSERT INTO ChiTietDonHang (MaDH, MaSP, SoLuong, DonGia) VALUES
(1,1,2,21700),(1,20,6,10000),(1,16,1,50000),
(2,8,1,250000),(2,27,2,18000),(2,20,12,10000),
(3,3,2,56900),(3,18,1,78000),(3,21,6,12000),
(4,31,1,1500000),(4,32,1,450000),
(5,29,3,30000),(5,28,1,120000),(5,30,2,35000),
(6,13,2,40000),(6,14,1,90000),(6,15,1,75000),
(7,22,10,8000),(7,23,8,6000),(7,24,6,5000),
(8,19,12,20000),(8,20,24,10000),(8,21,12,12000),
(9,10,2,70000),(9,11,3,30000),(9,12,1,120000),
(10,4,4,20000),(10,5,3,18000),(10,6,2,25000),
(11,25,2,55000),(11,26,2,40000),(11,27,3,18000),
(12,1,4,21700),(12,2,2,27500),(12,3,1,56900),
(13,17,1,90000),(13,18,2,78000),(13,16,2,50000),
(14,7,2,45000),(14,8,1,250000),(14,9,2,35000),
(15,31,1,1500000),(15,33,1,650000);

UPDATE DonHang
SET TongTien =
    ISNULL((SELECT SUM(ThanhTien) FROM ChiTietDonHang WHERE MaDH = DonHang.MaDH), 0)
    * (1 - ISNULL((SELECT PhanTramGiam * 1.0 / 100 FROM KhuyenMai WHERE KhuyenMai.MaKM = DonHang.MaKM), 0));

INSERT INTO ThanhToan (MaDH, MaNV, PhuongThuc, TrangThai, NgayThanhToan) VALUES
(1,1,N'COD',N'Đã thanh toán',DATEADD(DAY,-19,GETDATE())),
(2,2,N'Momo',N'Chưa thanh toán',NULL),
(3,3,N'COD',N'Chưa thanh toán',NULL),
(4,4,N'COD',N'Chưa thanh toán',NULL),
(5,5,N'Chuyển khoản',N'Đã thanh toán',DATEADD(DAY,-11,GETDATE())),
(6,1,N'COD',N'Chưa thanh toán',NULL),
(7,2,N'COD',N'Chưa thanh toán',NULL),
(8,3,N'VNPay',N'Chưa thanh toán',NULL),
(9,4,N'Momo',N'Đã thanh toán',DATEADD(DAY,-6,GETDATE())),
(10,5,N'COD',N'Chưa thanh toán',NULL),
(11,1,N'Momo',N'Đã thanh toán',DATEADD(DAY,-4,GETDATE())),
(12,2,N'QR',N'Chưa thanh toán',NULL),
(13,3,N'COD',N'Chưa thanh toán',NULL),
(14,4,N'COD',N'Chưa thanh toán',NULL),
(15,5,N'Chuyển khoản',N'Chưa thanh toán',NULL);

INSERT INTO DanhGia (MaKH, MaSP, SoSao, NoiDung) VALUES
(1,1,5,N'Ngon và dễ uống'),
(2,8,5,N'Nước giặt thơm lâu'),
(3,18,4,N'Bánh ngon, giao nhanh'),
(4,31,5,N'Dùng ổn, đẹp'),
(5,29,4,N'Giá hợp lý');

INSERT INTO AdminCustomerStatus (MaKH, IsLocked, Reason, UpdatedAt) VALUES
(3,0,NULL,GETDATE()),
(4,1,N'Không nhận hàng nhiều lần',DATEADD(DAY,-2,GETDATE())),
(7,0,NULL,GETDATE()),
(8,0,NULL,GETDATE()),
(9,1,N'Nghi ngờ tạo đơn ảo, vui lòng liên hệ CSKH',DATEADD(DAY,-1,GETDATE()));

INSERT INTO AdminEmployeePermission (MaNV, IsLocked, CanManageProducts, CanManageOrders, CanManageCustomers, CanViewReports, CanManageEmployees) VALUES
(1,0,1,1,1,1,0),
(2,0,1,1,1,1,0),
(3,0,1,1,1,1,0),
(4,1,1,1,0,0,0),
(5,0,1,1,1,1,0),
(6,0,1,1,1,1,1);

INSERT INTO ThongBao (MaKH, MaDH, TieuDe, NoiDung, Loai, DaDoc, NgayTao) VALUES
(1,1,N'Đơn hàng đã giao', N'Đơn hàng #1 đã được giao thành công.', N'TrangThaiDonHang', 0, DATEADD(DAY,-19,GETDATE())),
(2,2,N'Đơn hàng đang giao', N'Đơn hàng #2 đang trên đường giao tới bạn.', N'TrangThaiDonHang', 0, DATEADD(DAY,-17,GETDATE())),
(4,4,N'Đơn hàng đã hủy', N'Đơn hàng #4 đã bị hủy. Lý do: Khách hẹn giao nhiều lần nhưng không nhận.', N'HuyDonHang', 0, DATEADD(DAY,-14,GETDATE())),
(2,12,N'Chờ thanh toán QR', N'Đơn hàng #12 cần được thanh toán trong vòng 10 phút kể từ khi đặt.', N'ThanhToanQR', 0, DATEADD(DAY,-4,GETDATE())),
(9,NULL,N'Tài khoản bị khóa', N'Tài khoản của bạn đang tạm khóa. Lý do: Nghi ngờ tạo đơn ảo, vui lòng liên hệ CSKH.', N'KhoaTaiKhoan', 0, DATEADD(DAY,-1,GETDATE()));
GO

CREATE TRIGGER TRG_UpdateTrangThai
ON DonHang
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF UPDATE(TrangThai)
    BEGIN
        INSERT INTO LichSuDonHang (MaDH, TrangThai, ThoiGian, MaNV, GhiChu)
        SELECT
            i.MaDH,
            i.TrangThai,
            GETDATE(),
            i.MaNV,
            CASE
                WHEN i.TrangThai = N'Đã hủy' AND i.LyDoHuy IS NOT NULL
                    THEN N'Đơn hàng bị hủy. Lý do: ' + i.LyDoHuy
                WHEN i.TrangThai = N'Hết hạn thanh toán'
                    THEN N'Đơn hàng hết hạn thanh toán QR'
                ELSE N'Cập nhật trạng thái đơn hàng'
            END
        FROM inserted i;
    END
END;
GO

INSERT INTO LichSuDonHang (MaDH, TrangThai, ThoiGian, MaNV, GhiChu)
SELECT
    MaDH,
    TrangThai,
    NgayDat,
    ISNULL(MaNV, 1),
    CASE
        WHEN TrangThai = N'Chờ thanh toán QR' THEN N'Tạo đơn và chờ thanh toán QR'
        WHEN TrangThai = N'Đã hủy' AND LyDoHuy IS NOT NULL THEN N'Tạo đơn và đã hủy. Lý do: ' + LyDoHuy
        ELSE N'Tạo đơn hàng'
    END
FROM DonHang;
GO

CREATE VIEW v_DonHangChiTiet AS
SELECT
    dh.MaDH,
    kh.TenKH,
    kh.SoDienThoai,
    kh.Email,
    dh.NgayDat,
    dh.TrangThai,
    dh.LoaiThanhToan,
    dh.HanThanhToan,
    dh.LyDoHuy,
    dh.TongTien,
    dc.DiaChi AS DiaChiGiao,
    km.TenKM,
    km.MaCode
FROM DonHang dh
JOIN KhachHang kh ON dh.MaKH = kh.MaKH
JOIN DiaChiGiaoHang dc ON dh.MaDC = dc.MaDC
LEFT JOIN KhuyenMai km ON dh.MaKM = km.MaKM;
GO
