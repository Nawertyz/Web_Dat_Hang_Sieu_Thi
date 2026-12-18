using APIBTL.Data;
using APIBTL.Models;
using APIBTL.Services;
using Microsoft.Extensions.Options;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Data.Common;

namespace APIBTL.Controllers
{
    [Route("api/admin")]
    [ApiController]
    [Authorize(Roles = "Admin,NhanVien")]
    public class AdminController : ControllerBase
    {
        private readonly MyDbContext _context;
        private readonly EmailService _emailService;
        private readonly OrderEmailTemplateService _orderEmailTemplateService;
        private readonly AccountEmailTemplateService _accountEmailTemplateService;

        public AdminController(MyDbContext context, EmailService emailService, OrderEmailTemplateService orderEmailTemplateService, AccountEmailTemplateService accountEmailTemplateService)
        {
            _context = context;
            _emailService = emailService;
            _orderEmailTemplateService = orderEmailTemplateService;
            _accountEmailTemplateService = accountEmailTemplateService;
        }

        private async Task EnsureSupportTablesAsync()
        {
            var sql = @"
IF OBJECT_ID(N'AdminCustomerStatus', N'U') IS NULL
BEGIN
    CREATE TABLE AdminCustomerStatus (
        MaKH INT NOT NULL PRIMARY KEY,
        IsLocked BIT NOT NULL DEFAULT 0,
        Reason NVARCHAR(500) NULL,
        UpdatedAt DATETIME NULL
    )
END
ELSE
BEGIN
    IF COL_LENGTH('AdminCustomerStatus','Reason') IS NULL ALTER TABLE AdminCustomerStatus ADD Reason NVARCHAR(500) NULL;
    IF COL_LENGTH('AdminCustomerStatus','UpdatedAt') IS NULL ALTER TABLE AdminCustomerStatus ADD UpdatedAt DATETIME NULL;
END
IF OBJECT_ID(N'AdminEmployeePermission', N'U') IS NULL
BEGIN
    CREATE TABLE AdminEmployeePermission (
        MaNV INT NOT NULL PRIMARY KEY,
        IsLocked BIT NOT NULL DEFAULT 0,
        CanManageProducts BIT NOT NULL DEFAULT 1,
        CanManageOrders BIT NOT NULL DEFAULT 1,
        CanManageCustomers BIT NOT NULL DEFAULT 1,
        CanViewReports BIT NOT NULL DEFAULT 1,
        CanManageEmployees BIT NOT NULL DEFAULT 0
    )
END
IF OBJECT_ID(N'OrderInventoryStatus', N'U') IS NULL
BEGIN
    CREATE TABLE OrderInventoryStatus (
        MaDH INT NOT NULL PRIMARY KEY,
        StockDeducted BIT NOT NULL DEFAULT 0,
        RestockedOnCancel BIT NOT NULL DEFAULT 0,
        UpdatedAt DATETIME NULL
    )
END
ELSE
BEGIN
    IF COL_LENGTH('OrderInventoryStatus','StockDeducted') IS NULL ALTER TABLE OrderInventoryStatus ADD StockDeducted BIT NOT NULL CONSTRAINT DF_OrderInventoryStatus_StockDeducted DEFAULT 0;
    IF COL_LENGTH('OrderInventoryStatus','RestockedOnCancel') IS NULL ALTER TABLE OrderInventoryStatus ADD RestockedOnCancel BIT NOT NULL CONSTRAINT DF_OrderInventoryStatus_RestockedOnCancel DEFAULT 0;
    IF COL_LENGTH('OrderInventoryStatus','UpdatedAt') IS NULL ALTER TABLE OrderInventoryStatus ADD UpdatedAt DATETIME NULL;
END";
            await _context.Database.ExecuteSqlRawAsync(sql);
        }

        private async Task<DataTable> QueryTableAsync(string sql, params (string Name, object? Value)[] parameters)
        {
            await EnsureSupportTablesAsync();
            var connection = _context.Database.GetDbConnection();
            if (connection.State != ConnectionState.Open) await connection.OpenAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = sql;
            foreach (var (name, value) in parameters)
            {
                var p = command.CreateParameter();
                p.ParameterName = name;
                p.Value = value ?? DBNull.Value;
                command.Parameters.Add(p);
            }
            await using var reader = await command.ExecuteReaderAsync();
            var table = new DataTable();
            table.Load(reader);
            return table;
        }

        private static bool TableHasRow(DataTable table) => table.Rows.Count > 0;
        private static bool GetBool(DataRow row, string name, bool fallback = false)
        {
            return row.Table.Columns.Contains(name) && row[name] != DBNull.Value ? Convert.ToBoolean(row[name]) : fallback;
        }


        private async Task<(bool StockDeducted, bool RestockedOnCancel)> GetOrderInventoryStateAsync(int orderId, DonHang? order = null)
        {
            await EnsureSupportTablesAsync();
            var table = await QueryTableAsync("SELECT StockDeducted, RestockedOnCancel FROM OrderInventoryStatus WHERE MaDH = @id", ("@id", orderId));
            if (TableHasRow(table))
                return (GetBool(table.Rows[0], "StockDeducted"), GetBool(table.Rows[0], "RestockedOnCancel"));

            var inferred = string.Equals(order?.LoaiThanhToan, "QR", StringComparison.OrdinalIgnoreCase);
            return (inferred, false);
        }

        private async Task SaveOrderInventoryStateAsync(int orderId, bool stockDeducted, bool restockedOnCancel)
        {
            await EnsureSupportTablesAsync();
            await _context.Database.ExecuteSqlInterpolatedAsync($@"
IF EXISTS (SELECT 1 FROM OrderInventoryStatus WHERE MaDH = {orderId})
    UPDATE OrderInventoryStatus
       SET StockDeducted = {stockDeducted},
           RestockedOnCancel = {restockedOnCancel},
           UpdatedAt = {DateTime.Now}
     WHERE MaDH = {orderId}
ELSE
    INSERT INTO OrderInventoryStatus (MaDH, StockDeducted, RestockedOnCancel, UpdatedAt)
    VALUES ({orderId}, {stockDeducted}, {restockedOnCancel}, {DateTime.Now})");
        }


        private bool IsAdminUser()
        {
            return User?.IsInRole("Admin") == true;
        }

        private IActionResult? ForbidIfNotAdmin()
        {
            if (IsAdminUser()) return null;
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Tài khoản nhân viên chỉ được xem và tìm kiếm dữ liệu." });
        }


        private IQueryable<KhachHang> GetVisibleCustomersQuery()
        {
            return _context.KhachHangs.Where(kh => !_context.TaiKhoans.Any(tk => tk.MaKH == kh.MaKH && (tk.Role == "Admin" || tk.Username == "admin")));
        }

        [HttpGet("categories")]
        public async Task<IActionResult> GetCategories()
        {
            var items = await _context.LoaiSanPhams.OrderBy(x => x.TenLoai).Select(x => new { x.MaLoai, x.TenLoai }).ToListAsync();
            return Ok(items);
        }

        [HttpGet("suppliers")]
        public async Task<IActionResult> GetSuppliers()
        {
            var items = await _context.NhaCungCaps.OrderBy(x => x.TenNCC).Select(x => new { x.MaNCC, x.TenNCC }).ToListAsync();
            return Ok(items);
        }

        [HttpGet("products")]
        public async Task<IActionResult> GetProducts([FromQuery] string? q = null, [FromQuery] int? categoryId = null, [FromQuery] string? status = null)
        {
            var query = _context.SanPhams.Include(x => x.LoaiSanPham).Include(x => x.NhaCungCap).AsQueryable();
            if (!string.IsNullOrWhiteSpace(q)) query = query.Where(x => x.TenSP.Contains(q));
            if (categoryId.HasValue) query = query.Where(x => x.MaLoai == categoryId.Value);
            if (!string.IsNullOrWhiteSpace(status)) query = query.Where(x => x.TrangThai == status);

            var items = await query.OrderBy(x => x.MaSP).Select(x => new
            {
                x.MaSP,
                x.TenSP,
                x.Gia,
                x.SoLuongTon,
                x.TrangThai,
                x.HinhAnh,
                x.MoTa,
                x.MaLoai,
                TenLoai = x.LoaiSanPham.TenLoai,
                x.MaNCC,
                TenNCC = x.NhaCungCap.TenNCC
            }).ToListAsync();
            return Ok(items);
        }

        public class ProductInput
        {
            [System.ComponentModel.DataAnnotations.Required]
            [System.ComponentModel.DataAnnotations.StringLength(200, MinimumLength = 2)]
            public string TenSP { get; set; } = string.Empty;
            [System.ComponentModel.DataAnnotations.Range(0, 1000000000)]
            public decimal Gia { get; set; }
            [System.ComponentModel.DataAnnotations.Range(0, 100000)]
            public int SoLuongTon { get; set; }
            public string? TrangThai { get; set; }
            public string? HinhAnh { get; set; }
            public string? MoTa { get; set; }
            [System.ComponentModel.DataAnnotations.Range(1, int.MaxValue)]
            public int MaLoai { get; set; }
            [System.ComponentModel.DataAnnotations.Range(1, int.MaxValue)]
            public int MaNCC { get; set; }
        }

        [HttpPost("products")]
        public async Task<IActionResult> CreateProduct(ProductInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            if (string.IsNullOrWhiteSpace(input.HinhAnh)) return BadRequest(new { message = "Vui lòng nhập ảnh sản phẩm." });
            var product = new SanPham
            {
                TenSP = input.TenSP,
                Gia = input.Gia,
                SoLuongTon = input.SoLuongTon,
                TrangThai = string.IsNullOrWhiteSpace(input.TrangThai) ? (input.SoLuongTon > 0 ? "Còn hàng" : "Hết hàng") : input.TrangThai,
                HinhAnh = input.HinhAnh!,
                MoTa = input.MoTa,
                MaLoai = input.MaLoai,
                MaNCC = input.MaNCC
            };
            _context.SanPhams.Add(product);
            await _context.SaveChangesAsync();
            return Ok(new { message = "Thêm sản phẩm thành công." });
        }

        [HttpPut("products/{id:int}")]
        public async Task<IActionResult> UpdateProduct(int id, ProductInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var product = await _context.SanPhams.FindAsync(id);
            if (product == null) return NotFound(new { message = "Không tìm thấy sản phẩm." });
            product.TenSP = input.TenSP;
            product.Gia = input.Gia;
            product.SoLuongTon = input.SoLuongTon;
            product.TrangThai = string.IsNullOrWhiteSpace(input.TrangThai) ? (input.SoLuongTon > 0 ? "Còn hàng" : "Hết hàng") : input.TrangThai!;
            product.HinhAnh = string.IsNullOrWhiteSpace(input.HinhAnh) ? product.HinhAnh : input.HinhAnh!;
            product.MoTa = input.MoTa;
            product.MaLoai = input.MaLoai;
            product.MaNCC = input.MaNCC;
            await _context.SaveChangesAsync();
            return Ok(new { message = "Cập nhật sản phẩm thành công." });
        }

        [HttpDelete("products/{id:int}")]
        public async Task<IActionResult> DeleteProduct(int id)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var product = await _context.SanPhams.FindAsync(id);
            if (product == null) return NotFound(new { message = "Không tìm thấy sản phẩm." });
            try
            {
                _context.SanPhams.Remove(product);
                await _context.SaveChangesAsync();
                return Ok(new { message = "Xóa sản phẩm thành công." });
            }
            catch
            {
                product.TrangThai = "Hết hàng";
                product.SoLuongTon = 0;
                await _context.SaveChangesAsync();
                return Ok(new { message = "Sản phẩm đang được dùng trong đơn hàng. Hệ thống đã chuyển sang Hết hàng thay vì xóa cứng." });
            }
        }

        [HttpGet("orders")]
        public async Task<IActionResult> GetOrders([FromQuery] string? q = null, [FromQuery] DateTime? from = null, [FromQuery] DateTime? to = null, [FromQuery] string? status = null)
        {
            var query = _context.DonHangs
                .Include(x => x.KhachHang)
                .Include(x => x.DiaChiGiaoHang)
                .AsQueryable();
            if (!string.IsNullOrWhiteSpace(q))
                query = query.Where(x => x.KhachHang.TenKH.Contains(q) || ("ORDER" + x.MaDH).Contains(q));
            if (from.HasValue) query = query.Where(x => x.NgayDat.Date >= from.Value.Date);
            if (to.HasValue) query = query.Where(x => x.NgayDat.Date <= to.Value.Date);
            if (!string.IsNullOrWhiteSpace(status)) query = query.Where(x => x.TrangThai == status);

            var items = await query.OrderByDescending(x => x.NgayDat).Select(x => new
            {
                x.MaDH,
                Code = "#ORDER" + x.MaDH,
                CustomerName = x.KhachHang.TenKH,
                x.NgayDat,
                x.TongTien,
                x.TrangThai
            }).ToListAsync();
            return Ok(items);
        }

        [HttpGet("orders/{id:int}")]
        public async Task<IActionResult> GetOrderDetail(int id)
        {
            var order = await _context.DonHangs
                .Include(x => x.KhachHang)
                .Include(x => x.DiaChiGiaoHang)
                .Include(x => x.ChiTietDonHangs)
                    .ThenInclude(x => x.SanPham)
                                .FirstOrDefaultAsync(x => x.MaDH == id);

            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });

            var payment = await _context.ThanhToans.Where(x => x.MaDH == order.MaDH).OrderByDescending(x => x.MaTT).FirstOrDefaultAsync();
            return Ok(new
            {
                order.MaDH,
                Code = "#ORDER" + order.MaDH,
                CustomerName = order.KhachHang.TenKH,
                Phone = order.KhachHang.SoDienThoai,
                Address = order.DiaChiGiaoHang.DiaChi,
                Note = order.DiaChiGiaoHang.GhiChu,
                order.NgayDat,
                order.TrangThai,
                order.TongTien,
                order.LyDoHuy,
                PaymentMethod = payment?.PhuongThuc ?? "COD",
                Items = order.ChiTietDonHangs.Select(x => new { x.MaSP, x.SanPham.TenSP, x.SoLuong, x.DonGia, ThanhTien = x.SoLuong * x.DonGia }).ToList()
            });
        }

        public class UpdateOrderStatusInput { [System.ComponentModel.DataAnnotations.Required] public string TrangThai { get; set; } = string.Empty; }

        [HttpPut("orders/{id:int}/status")]
        public async Task<IActionResult> UpdateOrderStatus(int id, UpdateOrderStatusInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var order = await _context.DonHangs.FindAsync(id);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });
            var status = (input.TrangThai ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(status)) return BadRequest(new { message = "Trạng thái không hợp lệ." });
            status = status switch { "Hoàn thành" => "Đã giao", "Hủy" => "Đã hủy", _ => status };
            order.TrangThai = status;
            try
            {
                var payment = await _context.ThanhToans.Where(x => x.MaDH == id).OrderByDescending(x => x.MaTT).FirstOrDefaultAsync();
                if (payment != null && (status == "Đã xác nhận" || status == "Đang chuẩn bị" || status == "Đang giao" || status == "Đã giao"))
                {
                    if (order.LoaiThanhToan == "QR") payment.PhuongThuc = "QR";
                    payment.TrangThai = "Đã thanh toán";
                    payment.NgayThanhToan = DateTime.Now;
                }
                _context.LichSuDonHangs.Add(new LichSuDonHang { MaDH = order.MaDH, TrangThai = status, ThoiGian = DateTime.Now, GhiChu = $"Admin cập nhật trạng thái sang {status}" });
                await _context.SaveChangesAsync();
                try {
                    _context.ThongBaos.Add(new ThongBao { MaKH = order.MaKH, MaDH = order.MaDH, TieuDe = "Cập nhật trạng thái đơn hàng", NoiDung = $"Đơn hàng LYN{order.MaDH:000000} đã chuyển sang trạng thái {status}.", Loai = "DonHang", DaDoc = false, NgayTao = DateTime.Now });
                    await _context.SaveChangesAsync();
                } catch {}
                var subject = status == "Đang giao" ? "Đơn hàng chuẩn bị giao đến" : status == "Đã giao" ? "Đơn hàng đã giao thành công" : "Cập nhật trạng thái đơn hàng";
                try { await SendOrderStatusEmailAsync(order.MaDH, subject); } catch {}
                return Ok(new { message = "Cập nhật trạng thái thành công.", maDH = order.MaDH, trangThai = order.TrangThai });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.InnerException?.Message ?? ex.Message });
            }
        }

        public class CancelOrderInput { public string LyDoHuy { get; set; } = string.Empty; }

        [HttpPost("orders/{id:int}/cancel")]
        public async Task<IActionResult> CancelOrder(int id, [FromBody] CancelOrderInput? input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var order = await _context.DonHangs.Include(x => x.ChiTietDonHangs).FirstOrDefaultAsync(x => x.MaDH == id);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });
            if (order.TrangThai == "Đã hủy") return Ok(new { message = "Đơn hàng đã ở trạng thái hủy.", maDH = order.MaDH, trangThai = order.TrangThai });
            order.TrangThai = "Đã hủy";
            order.LyDoHuy = string.IsNullOrWhiteSpace(input?.LyDoHuy) ? "Đơn hàng đã bị hủy bởi quản trị viên." : input!.LyDoHuy.Trim();
            var inventoryState = await GetOrderInventoryStateAsync(order.MaDH, order);
            if (inventoryState.StockDeducted && !inventoryState.RestockedOnCancel)
            {
                foreach (var item in order.ChiTietDonHangs)
                {
                    var product = await _context.SanPhams.FindAsync(item.MaSP);
                    if (product != null)
                    {
                        product.SoLuongTon += item.SoLuong;
                        product.TrangThai = product.SoLuongTon > 0 ? "Còn hàng" : "Hết hàng";
                    }
                }
                await SaveOrderInventoryStateAsync(order.MaDH, false, true);
            }
            _context.LichSuDonHangs.Add(new LichSuDonHang { MaDH = order.MaDH, TrangThai = order.TrangThai, ThoiGian = DateTime.Now, GhiChu = order.LyDoHuy });
            _context.ThongBaos.Add(new ThongBao { MaKH = order.MaKH, MaDH = order.MaDH, TieuDe = "Đơn hàng bị hủy", NoiDung = $"Đơn hàng LYN{order.MaDH:000000} đã bị hủy. {order.LyDoHuy}", Loai = "DonHang", DaDoc = false, NgayTao = DateTime.Now });
            await _context.SaveChangesAsync();
            await SendOrderStatusEmailAsync(order.MaDH, "Đơn hàng bị hủy");
            return Ok(new { message = "Đã hủy đơn hàng.", maDH = order.MaDH, trangThai = order.TrangThai });
        }

        [HttpGet("customers")]
        public async Task<IActionResult> GetCustomers([FromQuery] string? q = null)
        {
            await EnsureSupportTablesAsync();
            var query = GetVisibleCustomersQuery();
            if (!string.IsNullOrWhiteSpace(q))
                query = query.Where(x => x.TenKH.Contains(q) || x.SoDienThoai.Contains(q) || x.Email.Contains(q));

            var customers = await query.OrderBy(x => x.MaKH).Select(x => new { x.MaKH, x.TenKH, x.SoDienThoai, x.Email, x.DiaChi }).ToListAsync();
            var statusTable = await QueryTableAsync("SELECT MaKH, IsLocked FROM AdminCustomerStatus");
            var lockMap = statusTable.Rows.Cast<DataRow>().ToDictionary(r => Convert.ToInt32(r["MaKH"]), r => Convert.ToBoolean(r["IsLocked"]));

            var visibleCustomerIds = customers.Select(x => x.MaKH).ToList();
            var totals = await _context.DonHangs.Where(x => visibleCustomerIds.Contains(x.MaKH)).GroupBy(x => x.MaKH).Select(g => new { MaKH = g.Key, Total = g.Sum(x => x.TongTien) }).ToListAsync();
            var totalMap = totals.ToDictionary(x => x.MaKH, x => x.Total);

            var result = customers.Select(x => new
            {
                x.MaKH,
                x.TenKH,
                x.SoDienThoai,
                x.Email,
                x.DiaChi,
                IsLocked = lockMap.ContainsKey(x.MaKH) && lockMap[x.MaKH],
                TongTienDaMua = totalMap.ContainsKey(x.MaKH) ? totalMap[x.MaKH] : 0
            }).ToList();

            return Ok(result);
        }

        [HttpGet("customers/{id:int}")]
        public async Task<IActionResult> GetCustomerDetail(int id)
        {
            await EnsureSupportTablesAsync();
            var kh = await GetVisibleCustomersQuery().FirstOrDefaultAsync(x => x.MaKH == id);
            if (kh == null) return NotFound(new { message = "Không tìm thấy khách hàng." });
            var status = await QueryTableAsync("SELECT IsLocked, Reason FROM AdminCustomerStatus WHERE MaKH = @id", ("@id", id));
            var orders = await _context.DonHangs.Where(x => x.MaKH == id).OrderByDescending(x => x.NgayDat).Select(x => new { x.MaDH, x.NgayDat, x.TongTien, x.TrangThai }).ToListAsync();
            return Ok(new
            {
                kh.MaKH,
                kh.TenKH,
                kh.SoDienThoai,
                kh.Email,
                kh.DiaChi,
                IsLocked = TableHasRow(status) && GetBool(status.Rows[0], "IsLocked"),
                LockReason = TableHasRow(status) && status.Rows[0].Table.Columns.Contains("Reason") && status.Rows[0]["Reason"] != DBNull.Value ? Convert.ToString(status.Rows[0]["Reason"]) : string.Empty,
                TongTienDaMua = orders.Sum(x => x.TongTien),
                Orders = orders
            });
        }

        public class CustomerInput { [System.ComponentModel.DataAnnotations.Required] public string TenKH { get; set; } = string.Empty; [System.ComponentModel.DataAnnotations.Required] public string SoDienThoai { get; set; } = string.Empty; [System.ComponentModel.DataAnnotations.EmailAddress] public string Email { get; set; } = string.Empty; public string DiaChi { get; set; } = string.Empty; }
        public class LockInput { public bool IsLocked { get; set; } public string Reason { get; set; } = string.Empty; }

        [HttpPut("customers/{id:int}")]
        public async Task<IActionResult> UpdateCustomer(int id, CustomerInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var kh = await GetVisibleCustomersQuery().FirstOrDefaultAsync(x => x.MaKH == id);
            if (kh == null) return NotFound(new { message = "Không tìm thấy khách hàng." });
            kh.TenKH = input.TenKH;
            kh.SoDienThoai = input.SoDienThoai;
            kh.Email = input.Email;
            kh.DiaChi = input.DiaChi;
            var tk = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.MaKH == id);
            if (tk != null) tk.Username = input.SoDienThoai;
            await _context.SaveChangesAsync();
            return Ok(new { message = "Cập nhật khách hàng thành công." });
        }

        [HttpPut("customers/{id:int}/lock")]
        public async Task<IActionResult> UpdateCustomerLock(int id, LockInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var customer = await GetVisibleCustomersQuery().FirstOrDefaultAsync(x => x.MaKH == id);
            if (customer == null) return NotFound(new { message = "Không tìm thấy khách hàng." });
            if (input.IsLocked && string.IsNullOrWhiteSpace(input.Reason))
                return BadRequest(new { message = "Vui lòng nhập lý do khóa tài khoản." });

            await EnsureSupportTablesAsync();
            var reason = input.IsLocked ? input.Reason.Trim() : string.Empty;
            await _context.Database.ExecuteSqlInterpolatedAsync($@"
IF EXISTS (SELECT 1 FROM AdminCustomerStatus WHERE MaKH = {id})
    UPDATE AdminCustomerStatus
       SET IsLocked = {input.IsLocked},
           Reason = {reason},
           UpdatedAt = {DateTime.Now}
     WHERE MaKH = {id}
ELSE
    INSERT INTO AdminCustomerStatus (MaKH, IsLocked, Reason, UpdatedAt)
    VALUES ({id}, {input.IsLocked}, {reason}, {DateTime.Now})");

            if (!string.IsNullOrWhiteSpace(customer.Email))
            {
                try
                {
                    var emailHtml = input.IsLocked
                        ? _accountEmailTemplateService.BuildAccountLockedEmail(customer.TenKH, reason, System.DateTime.Now)
                        : _accountEmailTemplateService.BuildAccountUnlockedEmail(customer.TenKH, System.DateTime.Now);
                    var emailSubject = input.IsLocked
                        ? "[LYN Mart] Thông báo khóa tài khoản"
                        : "[LYN Mart] Thông báo mở khóa tài khoản";

                    await _emailService.SendAsync(customer.Email, emailSubject, emailHtml);
                }
                catch { }
            }

            return Ok(new { message = input.IsLocked ? "Đã khóa tài khoản khách hàng và gửi email thông báo." : "Đã mở khóa tài khoản khách hàng và gửi email thông báo." });
        }

        [HttpGet("employees")]
        public async Task<IActionResult> GetEmployees()
        {
            await EnsureSupportTablesAsync();
            var employees = await _context.NhanViens.OrderBy(x => x.MaNV).ToListAsync();
            var accounts = await _context.TaiKhoans.Where(x => x.MaNV != null).ToListAsync();
            var extras = await QueryTableAsync("SELECT * FROM AdminEmployeePermission");
            var extraMap = extras.Rows.Cast<DataRow>().ToDictionary(r => Convert.ToInt32(r["MaNV"]));
            var result = employees.Select(x =>
            {
                var tk = accounts.FirstOrDefault(a => a.MaNV == x.MaNV);
                var row = extraMap.ContainsKey(x.MaNV) ? extraMap[x.MaNV] : null;
                return new
                {
                    x.MaNV,
                    x.TenNV,
                    x.SoDienThoai,
                    x.Email,
                    Username = tk?.Username ?? x.SoDienThoai,
                    Role = tk?.Role ?? "NhanVien",
                    IsLocked = row != null && GetBool(row, "IsLocked"),
                    Permissions = new
                    {
                        CanManageProducts = row == null || GetBool(row, "CanManageProducts", true),
                        CanManageOrders = row == null || GetBool(row, "CanManageOrders", true),
                        CanManageCustomers = row == null || GetBool(row, "CanManageCustomers", true),
                        CanViewReports = row == null || GetBool(row, "CanViewReports", true),
                        CanManageEmployees = row != null && GetBool(row, "CanManageEmployees")
                    }
                };
            }).ToList();
            return Ok(result);
        }

        public class EmployeeInput
        {
            [System.ComponentModel.DataAnnotations.Required]
            public string TenNV { get; set; } = string.Empty;
            [System.ComponentModel.DataAnnotations.Required]
            public string SoDienThoai { get; set; } = string.Empty;
            [System.ComponentModel.DataAnnotations.EmailAddress]
            public string Email { get; set; } = string.Empty;
            [System.ComponentModel.DataAnnotations.Required]
            public string Username { get; set; } = string.Empty;
            [System.ComponentModel.DataAnnotations.MinLength(6)]
            public string Password { get; set; } = "123456";
            public string Role { get; set; } = "NhanVien";
        }

        public class PermissionInput
        {
            public bool IsLocked { get; set; }
            public bool CanManageProducts { get; set; }
            public bool CanManageOrders { get; set; }
            public bool CanManageCustomers { get; set; }
            public bool CanViewReports { get; set; }
            public bool CanManageEmployees { get; set; }
        }

        [HttpPost("employees")]
        public async Task<IActionResult> CreateEmployee(EmployeeInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var nv = new NhanVien { TenNV = input.TenNV, SoDienThoai = input.SoDienThoai, Email = input.Email };
            _context.NhanViens.Add(nv);
            await _context.SaveChangesAsync();
            _context.TaiKhoans.Add(new TaiKhoan
            {
                Username = string.IsNullOrWhiteSpace(input.Username) ? input.SoDienThoai : input.Username,
                Password = string.IsNullOrWhiteSpace(input.Password) ? "123456" : input.Password,
                Role = string.IsNullOrWhiteSpace(input.Role) ? "NhanVien" : input.Role,
                NgayTao = DateTime.Now,
                MaNV = nv.MaNV
            });
            await _context.SaveChangesAsync();
            return Ok(new { message = "Thêm nhân viên thành công." });
        }

        [HttpPut("employees/{id:int}")]
        public async Task<IActionResult> UpdateEmployee(int id, EmployeeInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var nv = await _context.NhanViens.FindAsync(id);
            if (nv == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
            nv.TenNV = input.TenNV;
            nv.SoDienThoai = input.SoDienThoai;
            nv.Email = input.Email;
            var tk = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.MaNV == id);
            if (tk != null)
            {
                tk.Username = string.IsNullOrWhiteSpace(input.Username) ? input.SoDienThoai : input.Username;
                tk.Role = string.IsNullOrWhiteSpace(input.Role) ? tk.Role : input.Role;
                if (!string.IsNullOrWhiteSpace(input.Password)) tk.Password = input.Password;
            }
            await _context.SaveChangesAsync();
            return Ok(new { message = "Cập nhật nhân viên thành công." });
        }

        [HttpDelete("employees/{id:int}")]
        public async Task<IActionResult> DeleteEmployee(int id)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var hasOrders = await _context.DonHangs.AnyAsync(x => x.MaNV == id);
            if (hasOrders) return BadRequest(new { message = "Không thể xóa nhân viên đang gắn với đơn hàng." });
            var tk = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.MaNV == id);
            if (tk != null) _context.TaiKhoans.Remove(tk);
            var nv = await _context.NhanViens.FindAsync(id);
            if (nv == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
            _context.NhanViens.Remove(nv);
            await _context.SaveChangesAsync();
            await _context.Database.ExecuteSqlRawAsync("DELETE FROM AdminEmployeePermission WHERE MaNV = {0}", id);
            return Ok(new { message = "Xóa nhân viên thành công." });
        }

        [HttpPut("employees/{id:int}/permissions")]
        public async Task<IActionResult> UpdateEmployeePermissions(int id, PermissionInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            await EnsureSupportTablesAsync();
            await _context.Database.ExecuteSqlInterpolatedAsync($@"
IF EXISTS (SELECT 1 FROM AdminEmployeePermission WHERE MaNV = {id})
    UPDATE AdminEmployeePermission
    SET IsLocked = {input.IsLocked},
        CanManageProducts = {input.CanManageProducts},
        CanManageOrders = {input.CanManageOrders},
        CanManageCustomers = {input.CanManageCustomers},
        CanViewReports = {input.CanViewReports},
        CanManageEmployees = {input.CanManageEmployees}
    WHERE MaNV = {id}
ELSE
    INSERT INTO AdminEmployeePermission (MaNV, IsLocked, CanManageProducts, CanManageOrders, CanManageCustomers, CanViewReports, CanManageEmployees)
    VALUES ({id}, {input.IsLocked}, {input.CanManageProducts}, {input.CanManageOrders}, {input.CanManageCustomers}, {input.CanViewReports}, {input.CanManageEmployees})");
            return Ok(new { message = "Lưu phân quyền thành công." });
        }

        public class ChangePasswordInput { [System.ComponentModel.DataAnnotations.Required] public string OldPassword { get; set; } = string.Empty; [System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.MinLength(6)] public string NewPassword { get; set; } = string.Empty; }

        [HttpPut("admin-password")]
        public async Task<IActionResult> ChangeAdminPassword(ChangePasswordInput input)
        {
            var forbidden = ForbidIfNotAdmin();
            if (forbidden != null) return forbidden;
            var tk = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.Username == "admin" || x.Role == "Admin");
            var currentPassword = tk?.Password ?? "123456";
            if (currentPassword != input.OldPassword) return BadRequest(new { message = "Mật khẩu cũ không đúng." });

            if (tk == null)
            {
                tk = new TaiKhoan
                {
                    Username = "admin",
                    Password = input.NewPassword,
                    Role = "Admin",
                    NgayTao = DateTime.Now
                };
                _context.TaiKhoans.Add(tk);
            }
            else
            {
                tk.Password = input.NewPassword;
            }

            await _context.SaveChangesAsync();
            return Ok(new { message = "Đổi mật khẩu admin thành công." });
        }

        [HttpGet("reports")]
        public async Task<IActionResult> GetReports([FromQuery] DateTime? from = null, [FromQuery] DateTime? to = null)
        {
            var allOrdersQuery = _context.DonHangs.AsQueryable();
            var minOrderDate = await allOrdersQuery.MinAsync(x => (DateTime?)x.NgayDat);
            var maxOrderDate = await allOrdersQuery.MaxAsync(x => (DateTime?)x.NgayDat);

            if (minOrderDate == null || maxOrderDate == null)
            {
                return Ok(new
                {
                    TotalRevenue = 0m,
                    TotalOrders = 0,
                    TotalCustomers = await GetVisibleCustomersQuery().CountAsync(),
                    DateRange = new { From = (string?)null, To = (string?)null },
                    Daily = new object[] { },
                    TopProducts = new object[] { },
                    StatusCounts = new object[] { }
                });
            }

            var start = (from?.Date ?? minOrderDate.Value.Date);
            var end = (to?.Date ?? maxOrderDate.Value.Date);
            if (start > end)
            {
                var temp = start;
                start = end;
                end = temp;
            }

            var orders = await _context.DonHangs
                .Where(x => x.NgayDat.Date >= start && x.NgayDat.Date <= end)
                .Include(x => x.ChiTietDonHangs)
                .ToListAsync();

            var daily = orders
                .GroupBy(x => x.NgayDat.Date)
                .OrderBy(g => g.Key)
                .Select(g => new { Date = g.Key.ToString("dd/MM"), Revenue = g.Sum(x => x.TongTien) })
                .ToList();

            var topProducts = await _context.ChiTietDonHangs
                .Include(x => x.SanPham)
                .Include(x => x.DonHang)
                .Where(x => x.DonHang.NgayDat.Date >= start && x.DonHang.NgayDat.Date <= end)
                .GroupBy(x => new { x.MaSP, x.SanPham.TenSP })
                .Select(g => new { MaSP = g.Key.MaSP, TenSP = g.Key.TenSP, SoLuong = g.Sum(x => x.SoLuong), DoanhThu = g.Sum(x => x.SoLuong * x.DonGia) })
                .OrderByDescending(x => x.SoLuong)
                .Take(10)
                .ToListAsync();

            var statusCounts = orders
                .GroupBy(x => x.TrangThai)
                .Select(g => new { Status = g.Key, Count = g.Count() })
                .ToList();

            return Ok(new
            {
                TotalRevenue = orders.Sum(x => x.TongTien),
                TotalOrders = orders.Count,
                TotalCustomers = await GetVisibleCustomersQuery().CountAsync(),
                DateRange = new
                {
                    From = start.ToString("yyyy-MM-dd"),
                    To = end.ToString("yyyy-MM-dd")
                },
                Daily = daily,
                TopProducts = topProducts,
                StatusCounts = statusCounts
            });
        }
        private async Task SendOrderStatusEmailAsync(int orderId, string subjectPrefix)
        {
            var order = await _context.DonHangs
                .Include(x => x.KhachHang)
                .Include(x => x.DiaChiGiaoHang)
                .Include(x => x.KhuyenMai)
                .Include(x => x.ChiTietDonHangs).ThenInclude(x => x.SanPham)
                .FirstOrDefaultAsync(x => x.MaDH == orderId);
            if (order == null || string.IsNullOrWhiteSpace(order.KhachHang?.Email)) return;

            var body = _orderEmailTemplateService.BuildOrderEmailHtml(order, subjectPrefix, false);
            await _emailService.SendAsync(order.KhachHang?.Email, $"{subjectPrefix} - LYN{order.MaDH:000000} - LYN Mart", body);
        }

    }
}
