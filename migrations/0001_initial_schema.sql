-- LYN Mart – schema chính thức trên Cloudflare D1 (SQLite).
-- Chuyển đổi từ SQL Server (legacy-dotnet/QuanLySieuThiOnline_FULL_DATA.sql) và các bảng
-- phụ mà API .NET tạo lúc chạy (AdminCustomerStatus, AdminEmployeePermission, OrderInventoryStatus).
--
-- Quy ước kiểu dữ liệu (xem docs/DATABASE_SCHEMA.md):
--   * Tiền: INTEGER theo đơn vị 1/100 đồng (tương đương DECIMAL(x,2) của SQL Server, không làm tròn).
--   * Thời điểm: TEXT ISO 8601 UTC (YYYY-MM-DDTHH:MM:SS.sssZ). Dữ liệu cũ là giờ Việt Nam (UTC+7)
--     và được quy đổi sang UTC khi migration.
--   * BIT -> INTEGER 0/1 có CHECK. NVARCHAR -> TEXT (UTF-8, giữ nguyên tiếng Việt).
--   * IDENTITY -> INTEGER PRIMARY KEY AUTOINCREMENT để không tái sử dụng mã đã xóa.

CREATE TABLE KhachHang (
    MaKH INTEGER PRIMARY KEY AUTOINCREMENT,
    TenKH TEXT NOT NULL CHECK (length(TenKH) BETWEEN 1 AND 100),
    SoDienThoai TEXT NOT NULL CHECK (length(SoDienThoai) BETWEEN 1 AND 15),
    Email TEXT NOT NULL CHECK (length(Email) <= 100),
    DiaChi TEXT NOT NULL CHECK (length(DiaChi) <= 200),
    CONSTRAINT UQ_KH_SDT UNIQUE (SoDienThoai)
);

-- SQL Server có UNIQUE(Email) nhưng API cũ tạo khách hàng với Email rỗng; giữ ràng buộc
-- duy nhất cho email thật và cho phép nhiều bản ghi chưa có email.
CREATE UNIQUE INDEX UQ_KH_Email ON KhachHang (Email COLLATE NOCASE) WHERE Email <> '';

CREATE TABLE NhanVien (
    MaNV INTEGER PRIMARY KEY AUTOINCREMENT,
    TenNV TEXT NOT NULL CHECK (length(TenNV) BETWEEN 1 AND 100),
    SoDienThoai TEXT NOT NULL CHECK (length(SoDienThoai) BETWEEN 1 AND 15),
    Email TEXT NOT NULL CHECK (length(Email) <= 100),
    CONSTRAINT UQ_NV_Email UNIQUE (Email),
    CONSTRAINT UQ_NV_SDT UNIQUE (SoDienThoai)
);

-- Password chứa chuỗi băm PBKDF2 dạng pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>.
-- Không lưu mật khẩu dạng rõ (bản SQL Server cũ lưu plaintext).
CREATE TABLE TaiKhoan (
    Username TEXT PRIMARY KEY CHECK (length(Username) BETWEEN 1 AND 50),
    Password TEXT NOT NULL CHECK (Password LIKE 'pbkdf2-sha256$%'),
    Role TEXT NOT NULL CHECK (Role IN ('Admin', 'KhachHang', 'NhanVien')),
    NgayTao TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    MaKH INTEGER NULL REFERENCES KhachHang (MaKH),
    MaNV INTEGER NULL REFERENCES NhanVien (MaNV),
    CONSTRAINT CK_TaiKhoan_User CHECK (
        (Role = 'Admin' AND MaKH IS NULL AND MaNV IS NULL) OR
        (Role = 'KhachHang' AND MaKH IS NOT NULL AND MaNV IS NULL) OR
        (Role = 'NhanVien' AND MaKH IS NULL AND MaNV IS NOT NULL)
    )
);
CREATE UNIQUE INDEX UQ_TaiKhoan_MaKH ON TaiKhoan (MaKH) WHERE MaKH IS NOT NULL;
CREATE UNIQUE INDEX UQ_TaiKhoan_MaNV ON TaiKhoan (MaNV) WHERE MaNV IS NOT NULL;

CREATE TABLE DiaChiGiaoHang (
    MaDC INTEGER PRIMARY KEY AUTOINCREMENT,
    MaKH INTEGER NOT NULL REFERENCES KhachHang (MaKH),
    DiaChi TEXT NOT NULL CHECK (length(DiaChi) <= 200),
    GhiChu TEXT NULL CHECK (GhiChu IS NULL OR length(GhiChu) <= 500)
);
CREATE INDEX IX_DiaChiGiaoHang_MaKH ON DiaChiGiaoHang (MaKH);

CREATE TABLE LoaiSanPham (
    MaLoai INTEGER PRIMARY KEY AUTOINCREMENT,
    TenLoai TEXT NOT NULL CHECK (length(TenLoai) BETWEEN 1 AND 100)
);

CREATE TABLE NhaCungCap (
    MaNCC INTEGER PRIMARY KEY AUTOINCREMENT,
    TenNCC TEXT NOT NULL CHECK (length(TenNCC) BETWEEN 1 AND 100),
    DiaChi TEXT NOT NULL CHECK (length(DiaChi) <= 200),
    SoDienThoai TEXT NOT NULL CHECK (length(SoDienThoai) <= 15)
);

-- Gia: 1/100 đồng. CK_SoLuongTon là chốt chặn cuối cùng chống bán vượt tồn: mọi lệnh trừ kho
-- chạy trong D1 batch, vi phạm CHECK làm hủy toàn bộ batch (không ghi một phần).
CREATE TABLE SanPham (
    MaSP INTEGER PRIMARY KEY AUTOINCREMENT,
    TenSP TEXT NOT NULL CHECK (length(TenSP) BETWEEN 1 AND 200),
    Gia INTEGER NOT NULL CHECK (Gia >= 0),
    SoLuongTon INTEGER NOT NULL CHECK (SoLuongTon >= 0),
    TrangThai TEXT NOT NULL DEFAULT 'Còn hàng' CHECK (TrangThai IN ('Còn hàng', 'Hết hàng')),
    HinhAnh TEXT NOT NULL CHECK (length(HinhAnh) <= 255),
    MoTa TEXT NULL CHECK (MoTa IS NULL OR length(MoTa) <= 2000),
    MaLoai INTEGER NOT NULL REFERENCES LoaiSanPham (MaLoai),
    MaNCC INTEGER NOT NULL REFERENCES NhaCungCap (MaNCC)
);
CREATE INDEX IX_SanPham_MaLoai ON SanPham (MaLoai);
CREATE INDEX IX_SanPham_MaNCC ON SanPham (MaNCC);

CREATE TABLE GioHang (
    MaGH INTEGER PRIMARY KEY AUTOINCREMENT,
    MaKH INTEGER NOT NULL REFERENCES KhachHang (MaKH),
    CONSTRAINT UQ_GioHang_MaKH UNIQUE (MaKH)
);

CREATE TABLE ChiTietGioHang (
    MaCTGH INTEGER PRIMARY KEY AUTOINCREMENT,
    MaGH INTEGER NOT NULL REFERENCES GioHang (MaGH) ON DELETE CASCADE,
    MaSP INTEGER NOT NULL REFERENCES SanPham (MaSP),
    SoLuong INTEGER NOT NULL CHECK (SoLuong > 0),
    CONSTRAINT UQ_GH_SP UNIQUE (MaGH, MaSP)
);

-- SoLuong: số lượt còn lại (NULL = không giới hạn). CHECK >= 0 chặn trừ lượt khi đã hết.
CREATE TABLE KhuyenMai (
    MaKM INTEGER PRIMARY KEY AUTOINCREMENT,
    TenKM TEXT NOT NULL CHECK (length(TenKM) BETWEEN 1 AND 100),
    MaCode TEXT NOT NULL CHECK (length(MaCode) BETWEEN 1 AND 50),
    PhanTramGiam INTEGER NOT NULL CHECK (PhanTramGiam BETWEEN 0 AND 100),
    NgayBatDau TEXT NOT NULL,
    NgayKetThuc TEXT NOT NULL,
    SoLuong INTEGER NULL CHECK (SoLuong IS NULL OR SoLuong >= 0),
    TrangThai TEXT NOT NULL DEFAULT 'Hoạt động' CHECK (TrangThai IN ('Hoạt động', 'Hết hạn', 'Tạm khóa')),
    MoTa TEXT NULL CHECK (MoTa IS NULL OR length(MoTa) <= 300),
    CONSTRAINT UQ_KhuyenMai_Code UNIQUE (MaCode),
    CONSTRAINT CK_NgayKM CHECK (NgayKetThuc >= NgayBatDau)
);

-- OrderKey: khóa duy nhất do server sinh cho mỗi lần tạo đơn, dùng để liên kết các dòng con
-- trong cùng một D1 batch và để chống tạo đơn trùng khi client gửi lại (Idempotency-Key).
-- GhiChuCapNhat: ghi chú cho lần đổi trạng thái gần nhất, trigger dùng để ghi lịch sử.
-- CapNhatToken: mã ngẫu nhiên của lần cập nhật trạng thái gần nhất. Các lệnh phụ (hoàn kho,
-- thanh toán, thông báo) trong cùng D1 batch chỉ chạy khi thấy đúng mã này, nhờ đó cả nhóm thao tác
-- là nguyên tử và không chạy lặp khi hai yêu cầu đến cùng lúc (D1 không có transaction tương tác).
CREATE TABLE DonHang (
    MaDH INTEGER PRIMARY KEY AUTOINCREMENT,
    MaKH INTEGER NOT NULL REFERENCES KhachHang (MaKH),
    MaNV INTEGER NULL REFERENCES NhanVien (MaNV),
    NgayDat TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    TrangThai TEXT NOT NULL DEFAULT 'Chờ xác nhận' CHECK (TrangThai IN (
        'Chờ xác nhận', 'Đã xác nhận', 'Đang chuẩn bị', 'Đang giao', 'Đã giao',
        'Chờ thanh toán QR', 'Hết hạn thanh toán', 'Đã hủy'
    )),
    TongTien INTEGER NOT NULL DEFAULT 0 CHECK (TongTien >= 0),
    MaKM INTEGER NULL REFERENCES KhuyenMai (MaKM),
    MaDC INTEGER NOT NULL REFERENCES DiaChiGiaoHang (MaDC),
    LoaiThanhToan TEXT NOT NULL DEFAULT 'COD' CHECK (LoaiThanhToan IN ('COD', 'Chuyển khoản', 'QR', 'Momo', 'VNPay')),
    HanThanhToan TEXT NULL,
    LyDoHuy TEXT NULL CHECK (LyDoHuy IS NULL OR length(LyDoHuy) <= 500),
    OrderKey TEXT NULL,
    IdempotencyKey TEXT NULL,
    GhiChuCapNhat TEXT NULL,
    CapNhatToken TEXT NULL
);
CREATE UNIQUE INDEX UQ_DonHang_OrderKey ON DonHang (OrderKey) WHERE OrderKey IS NOT NULL;
CREATE UNIQUE INDEX UQ_DonHang_Idempotency ON DonHang (MaKH, IdempotencyKey) WHERE IdempotencyKey IS NOT NULL;
CREATE INDEX IX_DonHang_MaKH_NgayDat ON DonHang (MaKH, NgayDat DESC);
CREATE INDEX IX_DonHang_NgayDat ON DonHang (NgayDat);
CREATE INDEX IX_DonHang_TrangThai ON DonHang (TrangThai);

CREATE TABLE LichSuDonHang (
    MaLS INTEGER PRIMARY KEY AUTOINCREMENT,
    MaDH INTEGER NOT NULL REFERENCES DonHang (MaDH),
    TrangThai TEXT NOT NULL CHECK (TrangThai IN (
        'Chờ xác nhận', 'Đã xác nhận', 'Đang chuẩn bị', 'Đang giao', 'Đã giao',
        'Chờ thanh toán QR', 'Hết hạn thanh toán', 'Đã hủy'
    )),
    ThoiGian TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    MaNV INTEGER NULL REFERENCES NhanVien (MaNV),
    GhiChu TEXT NULL
);
CREATE INDEX IX_LichSuDonHang_MaDH ON LichSuDonHang (MaDH, ThoiGian);

-- ThanhTien là cột sinh (tương đương computed PERSISTED của SQL Server).
CREATE TABLE ChiTietDonHang (
    MaCTDH INTEGER PRIMARY KEY AUTOINCREMENT,
    MaDH INTEGER NOT NULL REFERENCES DonHang (MaDH),
    MaSP INTEGER NOT NULL REFERENCES SanPham (MaSP),
    SoLuong INTEGER NOT NULL CHECK (SoLuong > 0),
    DonGia INTEGER NOT NULL CHECK (DonGia >= 0),
    ThanhTien INTEGER GENERATED ALWAYS AS (SoLuong * DonGia) STORED,
    CONSTRAINT UQ_DH_SP UNIQUE (MaDH, MaSP)
);
CREATE INDEX IX_ChiTietDonHang_MaSP ON ChiTietDonHang (MaSP);

-- 'Đã hủy' được API .NET cũ ghi cho thanh toán QR bị hủy dù CHECK SQL Server không cho phép;
-- D1 bổ sung giá trị này để dữ liệu cũ nhập được và hành vi được ghi nhận rõ.
-- KhachBaoDaChuyen: thời điểm khách bấm "Tôi đã chuyển khoản" (chờ đối soát, chưa phải đã thu).
CREATE TABLE ThanhToan (
    MaTT INTEGER PRIMARY KEY AUTOINCREMENT,
    MaDH INTEGER NOT NULL REFERENCES DonHang (MaDH),
    MaNV INTEGER NULL REFERENCES NhanVien (MaNV),
    PhuongThuc TEXT NOT NULL CHECK (PhuongThuc IN ('COD', 'Chuyển khoản', 'QR', 'Momo', 'VNPay')),
    TrangThai TEXT NOT NULL DEFAULT 'Chưa thanh toán' CHECK (TrangThai IN ('Chưa thanh toán', 'Đã thanh toán', 'Đã hủy')),
    NgayThanhToan TEXT NULL,
    KhachBaoDaChuyen TEXT NULL,
    MaGiaoDich TEXT NULL,
    CONSTRAINT CK_NgayThanhToan CHECK (
        (TrangThai = 'Đã thanh toán' AND NgayThanhToan IS NOT NULL) OR TrangThai <> 'Đã thanh toán'
    )
);
CREATE INDEX IX_ThanhToan_MaDH ON ThanhToan (MaDH, MaTT DESC);
-- Một mã giao dịch ngân hàng chỉ được dùng xác nhận một lần (chống webhook gửi lặp).
CREATE UNIQUE INDEX UQ_ThanhToan_MaGiaoDich ON ThanhToan (MaGiaoDich) WHERE MaGiaoDich IS NOT NULL;

CREATE TABLE DanhGia (
    MaDG INTEGER PRIMARY KEY AUTOINCREMENT,
    MaKH INTEGER NOT NULL REFERENCES KhachHang (MaKH),
    MaSP INTEGER NOT NULL REFERENCES SanPham (MaSP),
    SoSao INTEGER NOT NULL CHECK (SoSao BETWEEN 1 AND 5),
    NoiDung TEXT NULL CHECK (NoiDung IS NULL OR length(NoiDung) <= 300),
    CONSTRAINT UQ_KH_SP UNIQUE (MaKH, MaSP)
);

CREATE TABLE AdminCustomerStatus (
    MaKH INTEGER NOT NULL PRIMARY KEY REFERENCES KhachHang (MaKH),
    IsLocked INTEGER NOT NULL DEFAULT 0 CHECK (IsLocked IN (0, 1)),
    Reason TEXT NULL CHECK (Reason IS NULL OR length(Reason) <= 500),
    UpdatedAt TEXT NULL
);

CREATE TABLE AdminEmployeePermission (
    MaNV INTEGER NOT NULL PRIMARY KEY REFERENCES NhanVien (MaNV),
    IsLocked INTEGER NOT NULL DEFAULT 0 CHECK (IsLocked IN (0, 1)),
    CanManageProducts INTEGER NOT NULL DEFAULT 1 CHECK (CanManageProducts IN (0, 1)),
    CanManageOrders INTEGER NOT NULL DEFAULT 1 CHECK (CanManageOrders IN (0, 1)),
    CanManageCustomers INTEGER NOT NULL DEFAULT 1 CHECK (CanManageCustomers IN (0, 1)),
    CanViewReports INTEGER NOT NULL DEFAULT 1 CHECK (CanViewReports IN (0, 1)),
    CanManageEmployees INTEGER NOT NULL DEFAULT 0 CHECK (CanManageEmployees IN (0, 1))
);

-- Đánh dấu đơn đã trừ kho / đã hoàn kho khi hủy để không hoàn kho hai lần.
CREATE TABLE OrderInventoryStatus (
    MaDH INTEGER NOT NULL PRIMARY KEY REFERENCES DonHang (MaDH),
    StockDeducted INTEGER NOT NULL DEFAULT 0 CHECK (StockDeducted IN (0, 1)),
    RestockedOnCancel INTEGER NOT NULL DEFAULT 0 CHECK (RestockedOnCancel IN (0, 1)),
    UpdatedAt TEXT NULL
);

CREATE TABLE ThongBao (
    MaTB INTEGER PRIMARY KEY AUTOINCREMENT,
    MaKH INTEGER NOT NULL REFERENCES KhachHang (MaKH),
    MaDH INTEGER NULL REFERENCES DonHang (MaDH),
    TieuDe TEXT NOT NULL CHECK (length(TieuDe) <= 200),
    NoiDung TEXT NOT NULL CHECK (length(NoiDung) <= 1000),
    Loai TEXT NOT NULL CHECK (length(Loai) <= 50),
    DaDoc INTEGER NOT NULL DEFAULT 0 CHECK (DaDoc IN (0, 1)),
    NgayTao TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IX_ThongBao_MaKH ON ThongBao (MaKH, NgayTao DESC);

-- Mã đặt lại mật khẩu: chỉ lưu SHA-256 của mã, hết hạn sau 10 phút, dùng một lần.
CREATE TABLE PasswordReset (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    Username TEXT NOT NULL REFERENCES TaiKhoan (Username) ON DELETE CASCADE ON UPDATE CASCADE,
    CodeHash TEXT NOT NULL,
    ExpiresAt TEXT NOT NULL,
    UsedAt TEXT NULL,
    Attempts INTEGER NOT NULL DEFAULT 0 CHECK (Attempts >= 0),
    CreatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IX_PasswordReset_Username ON PasswordReset (Username, CreatedAt DESC);

-- Đếm đăng nhập sai để chặn dò mật khẩu (khóa tạm theo cửa sổ thời gian).
CREATE TABLE LoginAttempt (
    Username TEXT NOT NULL,
    AttemptAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IX_LoginAttempt_Username ON LoginAttempt (Username, AttemptAt);

-- Hộp thư đi: email chưa gửi được (chưa cấu hình SMTP hoặc lỗi mạng) được lưu lại để kiểm tra/gửi lại,
-- thay cho thư mục App_Data/email-log của bản .NET.
CREATE TABLE EmailOutbox (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    ToEmail TEXT NOT NULL,
    Subject TEXT NOT NULL,
    BodyText TEXT NOT NULL,
    Status TEXT NOT NULL CHECK (Status IN ('pending', 'sent', 'failed')),
    LastError TEXT NULL,
    CreatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    SentAt TEXT NULL
);

-- Lịch sử trạng thái đơn hàng được ghi tự động khi TrangThai đổi (tương đương TRG_UpdateTrangThai).
-- Ứng dụng đặt GhiChuCapNhat trong cùng câu UPDATE để lưu lý do cụ thể; không ghi tay thêm
-- để tránh lịch sử trùng lặp như bản .NET (vừa trigger vừa code cùng ghi).
CREATE TRIGGER TRG_DonHang_LichSu
AFTER UPDATE OF TrangThai ON DonHang
WHEN OLD.TrangThai IS NOT NEW.TrangThai
BEGIN
    INSERT INTO LichSuDonHang (MaDH, TrangThai, MaNV, GhiChu)
    VALUES (
        NEW.MaDH,
        NEW.TrangThai,
        NEW.MaNV,
        COALESCE(
            NEW.GhiChuCapNhat,
            CASE
                WHEN NEW.TrangThai = 'Đã hủy' AND NEW.LyDoHuy IS NOT NULL THEN 'Đơn hàng bị hủy. Lý do: ' || NEW.LyDoHuy
                WHEN NEW.TrangThai = 'Hết hạn thanh toán' THEN 'Đơn hàng hết hạn thanh toán QR'
                ELSE 'Cập nhật trạng thái đơn hàng'
            END
        )
    );
END;

-- Trạng thái còn/hết hàng luôn khớp tồn kho khi tồn kho thay đổi.
CREATE TRIGGER TRG_SanPham_TrangThaiTheoTon
AFTER UPDATE OF SoLuongTon ON SanPham
WHEN OLD.SoLuongTon IS NOT NEW.SoLuongTon
BEGIN
    UPDATE SanPham
    SET TrangThai = CASE WHEN NEW.SoLuongTon > 0 THEN 'Còn hàng' ELSE 'Hết hàng' END
    WHERE MaSP = NEW.MaSP;
END;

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
