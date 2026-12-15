using APIBTL.Data;
using APIBTL.DTOs;
using APIBTL.Models;
using APIBTL.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Microsoft.EntityFrameworkCore;
using System.Text.RegularExpressions;
using System.Data;
using System.Data.Common;

namespace APIBTL.Controllers
{
    [Route("api/store")]
    [ApiController]
    public class StoreController : ControllerBase
    {
        private readonly MyDbContext _context;
        private readonly JwtTokenService _jwtTokenService;
        private readonly EmailService _emailService;
        private readonly EmailSettings _emailSettings;
        private readonly OrderEmailTemplateService _orderEmailTemplateService;

        public StoreController(MyDbContext context, JwtTokenService jwtTokenService, EmailService emailService, IOptions<EmailSettings> emailOptions, OrderEmailTemplateService orderEmailTemplateService)
        {
            _context = context;
            _jwtTokenService = jwtTokenService;
            _emailService = emailService;
            _emailSettings = emailOptions.Value;
            _orderEmailTemplateService = orderEmailTemplateService;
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


        private async Task<(bool IsLocked, string Reason)> GetLockStateAsync(TaiKhoan? account)
        {
            await EnsureSupportTablesAsync();
            if (account == null) return (false, string.Empty);

            if (account.MaKH.HasValue)
            {
                var customerStatus = await QueryTableAsync("SELECT IsLocked, Reason FROM AdminCustomerStatus WHERE MaKH = @id", ("@id", account.MaKH.Value));
                if (TableHasRow(customerStatus) && GetBool(customerStatus.Rows[0], "IsLocked"))
                    return (true, customerStatus.Rows[0].Table.Columns.Contains("Reason") && customerStatus.Rows[0]["Reason"] != DBNull.Value ? Convert.ToString(customerStatus.Rows[0]["Reason"]) ?? string.Empty : string.Empty);
            }
            if (account.MaNV.HasValue)
            {
                var employeeStatus = await QueryTableAsync("SELECT IsLocked FROM AdminEmployeePermission WHERE MaNV = @id", ("@id", account.MaNV.Value));
                if (TableHasRow(employeeStatus) && GetBool(employeeStatus.Rows[0], "IsLocked"))
                    return (true, string.Empty);
            }
            return (false, string.Empty);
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

        [HttpGet("products")]
        public async Task<IActionResult> GetProducts([FromQuery] string? cat = null, [FromQuery] string? q = null)
        {
            var query = _context.SanPhams
                .Include(x => x.LoaiSanPham)
                .Include(x => x.NhaCungCap)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(q))
            {
                q = q.Trim();
                query = query.Where(x => x.TenSP.Contains(q) || x.NhaCungCap.TenNCC.Contains(q) || x.LoaiSanPham.TenLoai.Contains(q));
            }

            var products = await query
                .OrderBy(x => x.MaSP)
                .ToListAsync();

            var result = products
                .Select(ToProductDto)
                .Where(x => string.IsNullOrWhiteSpace(cat) || x.CategoryId == NormalizeSlug(cat))
                .ToList();

            return Ok(result);
        }

        [HttpGet("products/{id:int}")]
        public async Task<IActionResult> GetProduct(int id)
        {
            var product = await _context.SanPhams
                .Include(x => x.LoaiSanPham)
                .Include(x => x.NhaCungCap)
                .FirstOrDefaultAsync(x => x.MaSP == id);

            if (product == null) return NotFound();
            return Ok(ToProductDto(product));
        }

        [HttpGet("categories")]
        public async Task<IActionResult> GetCategories()
        {
            var categories = await _context.SanPhams
                .Include(x => x.LoaiSanPham)
                .Include(x => x.NhaCungCap)
                .GroupBy(x => new { x.MaLoai, x.LoaiSanPham.TenLoai })
                .Select(g => new CategoryDto
                {
                    Id = NormalizeSlug(g.Key.TenLoai),
                    Name = g.Key.TenLoai,
                    Brands = g.Select(x => x.NhaCungCap.TenNCC).Distinct().OrderBy(x => x).ToList()
                })
                .OrderBy(x => x.Name)
                .ToListAsync();

            return Ok(categories);
        }

        [HttpGet("promotions/available")]
        public async Task<IActionResult> GetAvailablePromotions([FromQuery] decimal orderAmount, [FromQuery] string? phone = null)
        {
            var promotions = await BuildPromotionOptionsAsync(orderAmount, phone);
            return Ok(promotions);
        }

        [HttpPost("promotions/validate")]
        public async Task<IActionResult> ValidatePromotion([FromBody] PromotionValidateRequest request)
        {
            var result = await ResolvePromotionAsync(request?.Code, request?.OrderAmount ?? 0, false, request?.Phone);
            return Ok(result);
        }

        [HttpPost("auth/register")]
        public async Task<IActionResult> Register(RegisterRequest request)
        {
            var phone = NormalizePhone(request.Phone);
            if (string.IsNullOrWhiteSpace(request.FullName) || string.IsNullOrWhiteSpace(phone) || string.IsNullOrWhiteSpace(request.Password))
                return BadRequest(new { message = "Thiếu thông tin đăng ký." });

            var existed = await _context.KhachHangs.FirstOrDefaultAsync(x => x.SoDienThoai == phone || x.Email == request.Email);
            if (existed != null)
                return BadRequest(new { message = "Số điện thoại hoặc email đã tồn tại." });

            var kh = new KhachHang
            {
                TenKH = request.FullName,
                SoDienThoai = phone,
                Email = request.Email ?? string.Empty,
                DiaChi = string.Empty
            };
            _context.KhachHangs.Add(kh);
            await _context.SaveChangesAsync();

            var tk = new TaiKhoan
            {
                Username = phone,
                Password = request.Password,
                Role = "KhachHang",
                NgayTao = DateTime.Now,
                MaKH = kh.MaKH
            };
            _context.TaiKhoans.Add(tk);
            await _context.SaveChangesAsync();

            return Ok(new UserProfileDto
            {
                MaKH = kh.MaKH,
                FullName = kh.TenKH,
                Phone = kh.SoDienThoai,
                Email = kh.Email,
                Address = kh.DiaChi,
                Role = "KhachHang",
                RedirectUrl = "/index.html",
                IsAdmin = false,
                Token = _jwtTokenService.GenerateToken(phone, "KhachHang", kh.MaKH)
            });
        }

        [HttpPost("auth/login")]
        public async Task<IActionResult> Login(LoginRequest request)
        {
            var username = (request.Phone ?? string.Empty).Trim();
            var normalized = NormalizePhone(request.Phone);

            var adminAccount = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.Username == "admin" || x.Role == "Admin");
            if (string.Equals(username, "admin", StringComparison.OrdinalIgnoreCase) &&
                adminAccount != null && !string.IsNullOrWhiteSpace(adminAccount.Password) &&
                request.Password == adminAccount.Password)
            {
                if (adminAccount.MaNV.HasValue)
                {
                    var adminStatus = await QueryTableAsync("SELECT IsLocked FROM AdminEmployeePermission WHERE MaNV = @id", ("@id", adminAccount.MaNV.Value));
                    if (TableHasRow(adminStatus) && GetBool(adminStatus.Rows[0], "IsLocked"))
                        return Unauthorized(new { message = "Tài khoản đã bị khóa." });
                }
                return Ok(new UserProfileDto
                {
                    FullName = "Admin",
                    Phone = "admin",
                    Email = "admin@lynmart.local",
                    Address = string.Empty,
                    Role = "Admin",
                    RedirectUrl = "/admin/index.html",
                    IsAdmin = true,
                    Token = _jwtTokenService.GenerateToken("admin", "Admin", adminAccount?.MaKH, adminAccount?.MaNV)
                });
            }

            var accountByPhone = await _context.TaiKhoans
                .Include(x => x.KhachHang)
                .Include(x => x.NhanVien)
                .FirstOrDefaultAsync(x => x.Username == normalized);

            if (accountByPhone == null)
                return Unauthorized(new { message = "SDT chưa được đăng ký" });

            var lockState = await GetLockStateAsync(accountByPhone);
            if (lockState.IsLocked)
                return Unauthorized(new { message = string.IsNullOrWhiteSpace(lockState.Reason) ? "Tài khoản đã bị khóa." : $"Tài khoản đã bị khóa. Lý do: {lockState.Reason}" });

            if (accountByPhone.Password != request.Password)
                return Unauthorized(new { message = "Số điện thoại hoặc mật khẩu chưa đúng." });

            var account = accountByPhone;

            var role = string.IsNullOrWhiteSpace(account.Role) ? "KhachHang" : account.Role.Trim();

            // Bất kỳ tài khoản nào gắn với bảng nhân viên đều đăng nhập theo quyền nhân viên đọc-only,
            // trừ tài khoản admin đặc biệt đã được xử lý phía trên bằng username = admin.
            if (account.NhanVien != null)
            {
                return Ok(new UserProfileDto
                {
                    FullName = account.NhanVien.TenNV,
                    Phone = account.Username,
                    Email = account.NhanVien.Email,
                    Address = string.Empty,
                    Role = "NhanVien",
                    RedirectUrl = "/admin/index.html",
                    IsAdmin = false,
                    Token = _jwtTokenService.GenerateToken(account.Username, "NhanVien", account.MaKH, account.MaNV)
                });
            }

            if (account.KhachHang == null)
                return Unauthorized(new { message = "Số điện thoại hoặc mật khẩu chưa đúng." });

            return Ok(new UserProfileDto
            {
                MaKH = account.KhachHang.MaKH,
                FullName = account.KhachHang.TenKH,
                Phone = account.KhachHang.SoDienThoai,
                Email = account.KhachHang.Email,
                Address = account.KhachHang.DiaChi,
                Role = role,
                RedirectUrl = "/index.html",
                IsAdmin = false,
                Token = _jwtTokenService.GenerateToken(account.Username, role, account.MaKH, account.MaNV)
            });
        }


        [HttpGet("auth/session-status")]
        public async Task<IActionResult> GetSessionStatus([FromQuery] string? phone = null, [FromQuery] string? username = null, [FromQuery] string? role = null)
        {
            await EnsureSupportTablesAsync();
            var normalizedPhone = NormalizePhone(phone);
            var normalizedUsername = (username ?? string.Empty).Trim();
            var normalizedRole = (role ?? string.Empty).Trim();

            TaiKhoan? account = null;
            if (string.Equals(normalizedUsername, "admin", StringComparison.OrdinalIgnoreCase) || string.Equals(normalizedPhone, "admin", StringComparison.OrdinalIgnoreCase) || string.Equals(normalizedRole, "Admin", StringComparison.OrdinalIgnoreCase))
                account = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.Username == "admin" || x.Role == "Admin");

            if (account == null && !string.IsNullOrWhiteSpace(normalizedUsername))
                account = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.Username == normalizedUsername);

            if (account == null && !string.IsNullOrWhiteSpace(normalizedPhone))
                account = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.Username == normalizedPhone || (x.KhachHang != null && x.KhachHang.SoDienThoai == normalizedPhone));

            if (account == null)
                return Ok(new { isLocked = false, exists = false, reason = string.Empty });

            var state = await GetLockStateAsync(account);
            return Ok(new { isLocked = state.IsLocked, exists = true, reason = state.Reason });
        }

        [HttpPost("auth/reset-password")]
        public async Task<IActionResult> ResetPassword(ResetPasswordRequest request)
        {
            var phone = NormalizePhone(request.Phone);
            var account = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.Username == phone);
            if (account == null) return NotFound(new { message = "Không tìm thấy tài khoản." });

            account.Password = request.Password;
            await _context.SaveChangesAsync();
            return Ok(new { message = "Cập nhật mật khẩu thành công." });
        }

        [HttpGet("users/{phone}")]
        public async Task<IActionResult> GetUser(string phone)
        {
            var normalized = NormalizePhone(phone);
            var kh = await _context.KhachHangs.FirstOrDefaultAsync(x => x.SoDienThoai == normalized);
            if (kh == null) return NotFound();

            return Ok(new UserProfileDto
            {
                MaKH = kh.MaKH,
                FullName = kh.TenKH,
                Phone = kh.SoDienThoai,
                Email = kh.Email,
                Address = kh.DiaChi,
                Role = "KhachHang",
                RedirectUrl = "/index.html",
                IsAdmin = false
            });
        }

        [HttpPut("users/{phone}")]
        public async Task<IActionResult> UpdateUser(string phone, UpdateProfileRequest request)
        {
            var normalized = NormalizePhone(phone);
            var kh = await _context.KhachHangs.FirstOrDefaultAsync(x => x.SoDienThoai == normalized);
            if (kh == null) return NotFound(new { message = "Không tìm thấy khách hàng." });

            if (!string.IsNullOrWhiteSpace(request.Phone) && NormalizePhone(request.Phone) != normalized)
            {
                var newPhone = NormalizePhone(request.Phone);
                var existsPhone = await _context.KhachHangs.AnyAsync(x => x.SoDienThoai == newPhone && x.MaKH != kh.MaKH);
                if (existsPhone) return BadRequest(new { message = "Số điện thoại đã tồn tại." });
                var existsUsername = await _context.TaiKhoans.AnyAsync(x => x.Username == newPhone && x.MaKH != kh.MaKH);
                if (existsUsername) return BadRequest(new { message = "Số điện thoại đã tồn tại." });

                var tk = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.MaKH == kh.MaKH);
                if (tk != null)
                {
                    var oldPassword = tk.Password;
                    var oldRole = tk.Role;
                    var oldNgayTao = tk.NgayTao;
                    var oldMaKH = tk.MaKH;
                    var oldMaNV = tk.MaNV;
                    _context.TaiKhoans.Remove(tk);
                    await _context.SaveChangesAsync();
                    _context.TaiKhoans.Add(new TaiKhoan
                    {
                        Username = newPhone,
                        Password = oldPassword,
                        Role = oldRole,
                        NgayTao = oldNgayTao,
                        MaKH = oldMaKH,
                        MaNV = oldMaNV
                    });
                }
                kh.SoDienThoai = newPhone;
                normalized = newPhone;
            }

            if (!string.IsNullOrWhiteSpace(request.Email)) kh.Email = request.Email;
            if (!string.IsNullOrWhiteSpace(request.FullName)) kh.TenKH = request.FullName;
            if (!string.IsNullOrWhiteSpace(request.Address)) kh.DiaChi = request.Address;

            if (!string.IsNullOrWhiteSpace(request.Password))
            {
                var tk = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.MaKH == kh.MaKH);
                if (tk != null) tk.Password = request.Password;
            }

            await _context.SaveChangesAsync();

            return Ok(new UserProfileDto
            {
                MaKH = kh.MaKH,
                FullName = kh.TenKH,
                Phone = kh.SoDienThoai,
                Email = kh.Email,
                Address = kh.DiaChi,
                Role = "KhachHang",
                RedirectUrl = "/index.html",
                IsAdmin = false
            });
        }

        [HttpGet("cart/{phone}")]
        public async Task<IActionResult> GetCart(string phone)
        {
            var customer = await GetCustomerByPhone(phone);
            if (customer == null)
            {
                return Ok(new CartDto
                {
                    Phone = NormalizePhone(phone),
                    Items = new List<CartItemDto>()
                });
            }

            var cart = await EnsureCart(customer.MaKH);
            var result = await BuildCartDto(cart.MaGH, customer.SoDienThoai);
            return Ok(result ?? new CartDto { CustomerId = customer.MaKH, Phone = customer.SoDienThoai, Items = new List<CartItemDto>() });
        }

        [HttpPut("cart/{phone}")]
        public async Task<IActionResult> ReplaceCart(string phone, UpdateCartRequest request)
        {
            var customer = await EnsureCustomerByPhone(phone);
            var cart = await EnsureCart(customer.MaKH);
            var normalizedItems = (request.Items ?? new List<CartItemRequest>())
                .Where(x => x.ProductId > 0 && x.Qty > 0)
                .GroupBy(x => x.ProductId)
                .Select(g => new CartItemRequest { ProductId = g.Key, Qty = g.Sum(x => x.Qty) })
                .ToList();

            var productIds = normalizedItems.Select(x => x.ProductId).Distinct().ToList();
            if (productIds.Any())
            {
                var existingProducts = await _context.SanPhams
                    .Where(x => productIds.Contains(x.MaSP))
                    .Select(x => x.MaSP)
                    .ToListAsync();

                if (existingProducts.Count != productIds.Count)
                    return BadRequest(new { message = "Có sản phẩm trong giỏ hàng không tồn tại." });
            }

            var currentItems = await _context.ChiTietGioHangs
                .Where(x => x.MaGH == cart.MaGH)
                .ToListAsync();

            _context.ChiTietGioHangs.RemoveRange(currentItems);
            await _context.SaveChangesAsync();

            foreach (var item in normalizedItems)
            {
                _context.ChiTietGioHangs.Add(new ChiTietGioHang
                {
                    MaGH = cart.MaGH,
                    MaSP = item.ProductId,
                    SoLuong = item.Qty
                });
            }

            await _context.SaveChangesAsync();
            var result = await BuildCartDto(cart.MaGH, customer.SoDienThoai);
            return Ok(result);
        }

        [HttpPost("cart/{phone}/items")]
        public async Task<IActionResult> AddCartItem(string phone, CartItemRequest request)
        {
            if (request.ProductId <= 0 || request.Qty <= 0)
                return BadRequest(new { message = "Dữ liệu giỏ hàng không hợp lệ." });

            var product = await _context.SanPhams.FirstOrDefaultAsync(x => x.MaSP == request.ProductId);
            if (product == null) return NotFound(new { message = "Không tìm thấy sản phẩm." });

            var customer = await EnsureCustomerByPhone(phone);
            var cart = await EnsureCart(customer.MaKH);
            var item = await _context.ChiTietGioHangs.FirstOrDefaultAsync(x => x.MaGH == cart.MaGH && x.MaSP == request.ProductId);

            if (item == null)
            {
                item = new ChiTietGioHang
                {
                    MaGH = cart.MaGH,
                    MaSP = request.ProductId,
                    SoLuong = request.Qty
                };
                _context.ChiTietGioHangs.Add(item);
            }
            else
            {
                item.SoLuong += request.Qty;
            }

            await _context.SaveChangesAsync();
            var result = await BuildCartDto(cart.MaGH, customer.SoDienThoai);
            return Ok(result);
        }

        [HttpPut("cart/{phone}/items/{productId:int}")]
        public async Task<IActionResult> UpdateCartItem(string phone, int productId, CartItemRequest request)
        {
            var customer = await EnsureCustomerByPhone(phone);
            var cart = await EnsureCart(customer.MaKH);
            var item = await _context.ChiTietGioHangs.FirstOrDefaultAsync(x => x.MaGH == cart.MaGH && x.MaSP == productId);

            if (request.Qty <= 0)
            {
                if (item != null)
                {
                    _context.ChiTietGioHangs.Remove(item);
                    await _context.SaveChangesAsync();
                }

                var removed = await BuildCartDto(cart.MaGH, customer.SoDienThoai);
                return Ok(removed);
            }

            var product = await _context.SanPhams.FirstOrDefaultAsync(x => x.MaSP == productId);
            if (product == null) return NotFound(new { message = "Không tìm thấy sản phẩm." });

            if (item == null)
            {
                item = new ChiTietGioHang
                {
                    MaGH = cart.MaGH,
                    MaSP = productId,
                    SoLuong = request.Qty
                };
                _context.ChiTietGioHangs.Add(item);
            }
            else
            {
                item.SoLuong = request.Qty;
            }

            await _context.SaveChangesAsync();
            var result = await BuildCartDto(cart.MaGH, customer.SoDienThoai);
            return Ok(result);
        }

        [HttpDelete("cart/{phone}/items/{productId:int}")]
        public async Task<IActionResult> DeleteCartItem(string phone, int productId)
        {
            var customer = await GetCustomerByPhone(phone);
            if (customer == null)
                return Ok(new CartDto { Phone = NormalizePhone(phone), Items = new List<CartItemDto>() });

            var cart = await _context.GioHangs.FirstOrDefaultAsync(x => x.MaKH == customer.MaKH);
            if (cart == null)
                return Ok(new CartDto { CustomerId = customer.MaKH, Phone = customer.SoDienThoai, Items = new List<CartItemDto>() });

            var item = await _context.ChiTietGioHangs.FirstOrDefaultAsync(x => x.MaGH == cart.MaGH && x.MaSP == productId);
            if (item != null)
            {
                _context.ChiTietGioHangs.Remove(item);
                await _context.SaveChangesAsync();
            }

            var result = await BuildCartDto(cart.MaGH, customer.SoDienThoai);
            return Ok(result);
        }

        [HttpDelete("cart/{phone}")]
        public async Task<IActionResult> ClearCartApi(string phone)
        {
            var customer = await GetCustomerByPhone(phone);
            if (customer == null)
                return Ok(new CartDto { Phone = NormalizePhone(phone), Items = new List<CartItemDto>() });

            var cart = await _context.GioHangs.FirstOrDefaultAsync(x => x.MaKH == customer.MaKH);
            if (cart == null)
                return Ok(new CartDto { CustomerId = customer.MaKH, Phone = customer.SoDienThoai, Items = new List<CartItemDto>() });

            var items = await _context.ChiTietGioHangs.Where(x => x.MaGH == cart.MaGH).ToListAsync();
            _context.ChiTietGioHangs.RemoveRange(items);
            await _context.SaveChangesAsync();

            var result = await BuildCartDto(cart.MaGH, customer.SoDienThoai);
            return Ok(result);
        }

        [HttpPost("orders")]
        public async Task<IActionResult> CreateOrder([FromBody] CreateOrderRequest request)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            try
            {
                if (request == null)
                    return BadRequest(new { message = "Không nhận được dữ liệu đặt hàng." });

                if (string.IsNullOrWhiteSpace(request.Phone))
                    return BadRequest(new { message = "Thiếu số điện thoại." });

                if (string.IsNullOrWhiteSpace(request.Receiver))
                    return BadRequest(new { message = "Thiếu tên người nhận." });

                if (request.Items == null || !request.Items.Any())
                    return BadRequest(new { message = "Giỏ hàng trống." });

                if (request.Items.Any(x => x.ProductId <= 0 || x.Qty <= 0))
                    return BadRequest(new { message = "Sản phẩm trong đơn không hợp lệ." });

                var phone = NormalizePhone(request.Phone);
                var fullAddress = BuildFullAddress(request);
                if (string.IsNullOrWhiteSpace(fullAddress))
                    return BadRequest(new { message = "Thiếu địa chỉ giao hàng." });

                var customer = await _context.KhachHangs.FirstOrDefaultAsync(x => x.SoDienThoai == phone);
                if (customer == null)
                {
                    customer = new KhachHang
                    {
                        TenKH = request.Receiver,
                        SoDienThoai = phone,
                        Email = request.Email ?? string.Empty,
                        DiaChi = fullAddress
                    };
                    _context.KhachHangs.Add(customer);
                    await _context.SaveChangesAsync();
                }
                else
                {
                    customer.TenKH = request.Receiver;
                    customer.Email = string.IsNullOrWhiteSpace(request.Email) ? customer.Email : request.Email;
                    customer.DiaChi = fullAddress;
                    await _context.SaveChangesAsync();
                }

                var note = (request.Note ?? string.Empty).Trim();
                if (note.Length > 200) note = note.Substring(0, 200);
                var deliveryLabel = string.IsNullOrWhiteSpace(request.DeliveryLabel) ? "Hôm nay 15:00 - 18:00" : request.DeliveryLabel.Trim();
                var persistedNote = BuildPersistedOrderNote(note, deliveryLabel);

                var diaChi = new DiaChiGiaoHang
                {
                    MaKH = customer.MaKH,
                    DiaChi = fullAddress,
                    GhiChu = persistedNote
                };
                _context.DiaChiGiaoHangs.Add(diaChi);
                await _context.SaveChangesAsync();

                var productIds = request.Items.Select(x => x.ProductId).Distinct().ToList();
                var products = await _context.SanPhams.Where(x => productIds.Contains(x.MaSP)).ToDictionaryAsync(x => x.MaSP, x => x);
                if (products.Count != productIds.Count)
                    return BadRequest(new { message = "Có sản phẩm không tồn tại." });

                decimal subtotal = 0;
                foreach (var item in request.Items)
                {
                    var p = products[item.ProductId];
                    if (p.SoLuongTon < item.Qty)
                        return BadRequest(new { message = $"Sản phẩm {p.TenSP} chỉ còn {p.SoLuongTon} trong tồn kho." });
                    subtotal += p.Gia * item.Qty;
                }

                var promo = await ResolvePromotionAsync(request.PromoCode, subtotal, true, request.Phone);
                var shippingFee = subtotal >= 300000 ? 0 : 15000;
                var finalTotal = subtotal + shippingFee;
                if (promo.Valid)
                {
                    finalTotal = Math.Max(0, subtotal + shippingFee - promo.DiscountAmount);
                    if (promo.PromotionId.HasValue)
                    {
                        note = string.IsNullOrWhiteSpace(note) ? $"Áp dụng mã {promo.Code}" : $"{note} | Áp dụng mã {promo.Code}";
                        persistedNote = BuildPersistedOrderNote(note, deliveryLabel);
                        diaChi.GhiChu = persistedNote;
                        var km = await _context.KhuyenMais.FirstOrDefaultAsync(x => x.MaKM == promo.PromotionId.Value);
                        if (km != null && km.SoLuong.HasValue && km.SoLuong.Value > 0) km.SoLuong -= 1;
                    }
                }

                var paymentMethod = NormalizePaymentMethod(request.Payment);
                var orderStatus = paymentMethod == "QR" ? "Chờ thanh toán QR" : "Chờ xác nhận";

                var order = new DonHang
                {
                    MaKH = customer.MaKH,
                    NgayDat = DateTime.Now,
                    TrangThai = orderStatus,
                    TongTien = finalTotal,
                    MaDC = diaChi.MaDC,
                    MaKM = promo.PromotionId,
                    LoaiThanhToan = paymentMethod,
                    HanThanhToan = paymentMethod == "QR" ? DateTime.Now.AddMinutes(1) : null,
                    LyDoHuy = null,
                    ChiTietDonHangs = new List<ChiTietDonHang>()
                };

                foreach (var item in request.Items)
                {
                    var p = products[item.ProductId];
                    p.SoLuongTon = Math.Max(0, p.SoLuongTon - item.Qty);
                    p.TrangThai = p.SoLuongTon > 0 ? "Còn hàng" : "Hết hàng";
                    order.ChiTietDonHangs.Add(new ChiTietDonHang { MaSP = p.MaSP, SoLuong = item.Qty, DonGia = p.Gia });
                }

                _context.DonHangs.Add(order);
                await _context.SaveChangesAsync();

                _context.ThanhToans.Add(new ThanhToan
                {
                    MaDH = order.MaDH,
                    PhuongThuc = paymentMethod,
                    TrangThai = "Chưa thanh toán"
                });

                _context.LichSuDonHangs.Add(new LichSuDonHang
                {
                    MaDH = order.MaDH,
                    TrangThai = orderStatus,
                    ThoiGian = DateTime.Now,
                    GhiChu = paymentMethod == "QR" ? "Tạo đơn chờ thanh toán QR trong 1 phút." : "Tạo đơn hàng thành công và đã trừ tồn kho."
                });

                _context.ThongBaos.Add(new ThongBao
                {
                    MaKH = customer.MaKH,
                    MaDH = order.MaDH,
                    TieuDe = paymentMethod == "QR" ? "Đơn hàng đang chờ thanh toán" : "Đặt hàng thành công",
                    NoiDung = paymentMethod == "QR" ? $"Đơn hàng LYN{order.MaDH:000000} đang chờ thanh toán QR. Tổng tiền: {finalTotal:N0}đ." : $"Đơn hàng LYN{order.MaDH:000000} đã được tạo và tồn kho đã cập nhật. Tổng tiền: {finalTotal:N0}đ.",
                    Loai = "DonHang",
                    DaDoc = false,
                    NgayTao = DateTime.Now
                });

                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                // Ghi trạng thái tồn kho SAU khi commit để tránh conflict với transaction
                await SaveOrderInventoryStateAsync(order.MaDH, true, false);
                if (paymentMethod != "QR")
                    await SendOrderEmailAsync(order.MaDH, "Đặt hàng thành công", false);

                var result = await BuildOrderDto(order.MaDH);
                return Ok(result);
            }
            catch (Exception ex)
            {
                await transaction.RollbackAsync();
                return StatusCode(500, new
                {
                    message = "Lỗi tạo đơn hàng",
                    error = ex.Message,
                    inner = ex.InnerException?.Message
                });
            }
        }

        [HttpGet("orders/{id:int}")]
        public async Task<IActionResult> GetOrder(int id, [FromQuery] string? phone = null)
        {
            var order = await BuildOrderDto(id);
            if (order == null) return NotFound();
            var normalizedPhone = NormalizePhone(phone);
            if (string.IsNullOrWhiteSpace(normalizedPhone) || !string.Equals(order.Phone, normalizedPhone, StringComparison.Ordinal))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xem đơn hàng này." });
            return Ok(order);
        }

        [HttpGet("orders/{id:int}/payment-qr")]
        public async Task<IActionResult> GetOrderPaymentQr(int id)
        {
            var dto = await BuildOrderPaymentQrDto(id);
            if (dto == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });
            if (dto.IsExpired) return StatusCode(StatusCodes.Status410Gone, new { message = "Mã QR đã hết hiệu lực." });
            return Ok(dto);
        }

        [HttpGet("orders/{id:int}/payment-qr-image")]
        public async Task<IActionResult> GetOrderPaymentQrImage(int id)
        {
            var order = await _context.DonHangs.FirstOrDefaultAsync(x => x.MaDH == id);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });
            await SyncExpiredQrOrderAsync(order);
            if (!string.Equals(order.LoaiThanhToan, "QR", StringComparison.OrdinalIgnoreCase)) return NotFound(new { message = "Đơn hàng không dùng QR." });
            var expiresAt = order.HanThanhToan ?? order.NgayDat.AddMinutes(1);
            if (order.TrangThai == "Đã hủy" || expiresAt <= DateTime.Now) return NotFound(new { message = "Mã QR không tồn tại hoặc đã hết hiệu lực." });
            var transferContent = $"LYN{order.MaDH:000000}";
            Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
            Response.Headers.Pragma = "no-cache";
            return Redirect(BuildRawQrImageUrl(order, transferContent));
        }
        [HttpPost("payments/webhook/sepay")]
        public async Task<IActionResult> SepayWebhook(
    [FromBody] SepayWebhookRequest request,
    [FromHeader(Name = "Authorization")] string? authorization)
        {
            if (string.IsNullOrWhiteSpace(_emailSettings.WebhookSecret) ||
                string.IsNullOrWhiteSpace(authorization) ||
                authorization != $"Apikey {_emailSettings.WebhookSecret}")
            {
                return Unauthorized(new { message = "Sai API Key" });
            }

            var transferContent = request.Content ?? request.Description ?? "";
            var amount = request.TransferAmount ?? request.Amount ?? 0;

            var match = Regex.Match(transferContent.ToUpper(), @"LYN\d+");
            if (!match.Success)
                return BadRequest(new { message = "Không tìm thấy mã đơn" });

            var orderCode = match.Value;

            var webhook = new BankTransferWebhookRequest
            {
                Secret = _emailSettings.WebhookSecret,
                OrderCode = orderCode,
                TransferContent = transferContent,
                Amount = amount
            };

            return await ConfirmBankTransfer(webhook);
        }
        [HttpPost("orders/{id:int}/expire-if-needed")]
        public async Task<IActionResult> ExpireIfNeeded(int id)
        {
            var order = await _context.DonHangs.Include(x => x.ChiTietDonHangs).ThenInclude(x => x.SanPham).FirstOrDefaultAsync(x => x.MaDH == id);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });
            await SyncExpiredQrOrderAsync(order, true);
            return Ok(new { success = true, status = order.TrangThai });
        }

        [HttpGet("orders/{id:int}/payment-status")]
        public async Task<IActionResult> GetPaymentStatus(int id)
        {
            var order = await _context.DonHangs.FirstOrDefaultAsync(x => x.MaDH == id);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });

            await SyncExpiredQrOrderAsync(order);
            var payment = await _context.ThanhToans.Where(x => x.MaDH == id).OrderByDescending(x => x.MaTT).FirstOrDefaultAsync();
            var paid = string.Equals(payment?.TrangThai, "Đã thanh toán", StringComparison.OrdinalIgnoreCase);
            var expired = order.TrangThai == "Đã hủy";
            return Ok(new { paid, expired, status = order.TrangThai, paymentStatus = payment?.TrangThai ?? "Chưa thanh toán" });
        }

        [HttpPost("payments/webhook/bank-transfer")]
        public async Task<IActionResult> ConfirmBankTransfer([FromBody] BankTransferWebhookRequest request)
        {
            var expectedSecret = _emailSettings.WebhookSecret ?? string.Empty;
            if (string.IsNullOrWhiteSpace(expectedSecret) ||
                !string.Equals(request.Secret, expectedSecret, StringComparison.Ordinal))
                return Unauthorized(new { message = "Sai webhook secret." });

            var orderId = ParseOrderCode(request.OrderCode, request.TransferContent);
            if (orderId <= 0) return BadRequest(new { message = "Mã đơn hàng không hợp lệ." });

            var order = await _context.DonHangs.Include(x => x.ChiTietDonHangs).ThenInclude(x => x.SanPham).FirstOrDefaultAsync(x => x.MaDH == orderId);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });

            await SyncExpiredQrOrderAsync(order);
            if (order.TrangThai == "Đã hủy")
                return BadRequest(new { message = "Đơn hàng đã hết hạn thanh toán." });

            var payment = await _context.ThanhToans.Where(x => x.MaDH == orderId).OrderByDescending(x => x.MaTT).FirstOrDefaultAsync();
            if (payment == null) return NotFound(new { message = "Không tìm thấy thanh toán." });
            if (payment.TrangThai == "Đã thanh toán") return Ok(new { message = "Đơn đã được xác nhận trước đó." });

            var expectedCode = $"LYN{orderId:000000}";
            if (request.Amount < order.TongTien)
                return BadRequest(new { message = "Số tiền chuyển khoản chưa đủ." });
            if (!((request.TransferContent ?? string.Empty).Contains(expectedCode, StringComparison.OrdinalIgnoreCase) || (request.OrderCode ?? string.Empty).Contains(expectedCode, StringComparison.OrdinalIgnoreCase)))
                return BadRequest(new { message = "Nội dung chuyển khoản chưa chứa mã đơn hàng." });

            payment.TrangThai = "Đã thanh toán";
            payment.NgayThanhToan = DateTime.Now;
            payment.PhuongThuc = order.LoaiThanhToan == "QR" ? "QR" : "Chuyển khoản";
            order.TrangThai = "Đã xác nhận";
            _context.LichSuDonHangs.Add(new LichSuDonHang { MaDH = order.MaDH, TrangThai = order.TrangThai, ThoiGian = DateTime.Now, GhiChu = "Xác nhận chuyển khoản thành công qua webhook." });
            _context.ThongBaos.Add(new ThongBao { MaKH = order.MaKH, MaDH = order.MaDH, TieuDe = "Thanh toán thành công", NoiDung = $"Đơn hàng LYN{order.MaDH:000000} đã thanh toán thành công.", Loai = "DonHang", DaDoc = false, NgayTao = DateTime.Now });
            await _context.SaveChangesAsync();
            await SendOrderEmailAsync(order.MaDH, "Thanh toán thành công", false);
            return Ok(new { success = true, message = "Đã xác nhận chuyển khoản thành công." });
        }



        [HttpPost("orders/{id:int}/confirm-qr")]
        public async Task<IActionResult> ConfirmQrPayment(int id)
        {
            var order = await _context.DonHangs.Include(x => x.ChiTietDonHangs).ThenInclude(x => x.SanPham).FirstOrDefaultAsync(x => x.MaDH == id);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });
            await SyncExpiredQrOrderAsync(order);
            if (order.TrangThai == "Đã hủy") return BadRequest(new { message = "Đơn hàng đã hết hạn thanh toán." });
            if (order.LoaiThanhToan != "QR") return BadRequest(new { message = "Đơn hàng này không sử dụng thanh toán QR." });
            var payment = await _context.ThanhToans.Where(x => x.MaDH == id).OrderByDescending(x => x.MaTT).FirstOrDefaultAsync();
            if (payment == null) return NotFound(new { message = "Không tìm thấy thanh toán." });
            if (payment.TrangThai == "Đã thanh toán") return Ok(new { success = true, message = "Đơn hàng đã được thanh toán." });
            payment.TrangThai = "Đã thanh toán";
            payment.NgayThanhToan = DateTime.Now;
            payment.PhuongThuc = "QR";
            order.TrangThai = "Đã xác nhận";
            _context.LichSuDonHangs.Add(new LichSuDonHang { MaDH = order.MaDH, TrangThai = order.TrangThai, ThoiGian = DateTime.Now, GhiChu = "Khách hàng xác nhận đã chuyển khoản QR thành công." });
            _context.ThongBaos.Add(new ThongBao { MaKH = order.MaKH, MaDH = order.MaDH, TieuDe = "Thanh toán thành công", NoiDung = $"Đơn hàng LYN{order.MaDH:000000} đã thanh toán thành công.", Loai = "DonHang", DaDoc = false, NgayTao = DateTime.Now });
            await _context.SaveChangesAsync();
            try { await SendOrderEmailAsync(order.MaDH, "Thanh toán thành công", false); } catch { }
            var dto = await BuildOrderDto(order.MaDH);
            return Ok(dto);
        }

        [HttpPost("orders/{id:int}/invalidate-qr")]
        public async Task<IActionResult> InvalidateQrOrder(int id)
        {
            var order = await _context.DonHangs.Include(x => x.ChiTietDonHangs).FirstOrDefaultAsync(x => x.MaDH == id);
            if (order == null) return Ok(new { success = true });
            var payment = await _context.ThanhToans.Where(x => x.MaDH == id).OrderByDescending(x => x.MaTT).FirstOrDefaultAsync();
            if (order.LoaiThanhToan == "QR" && order.TrangThai == "Chờ thanh toán QR" && (payment == null || payment.TrangThai != "Đã thanh toán"))
            {
                order.HanThanhToan = DateTime.Now.AddSeconds(-1);
                await SyncExpiredQrOrderAsync(order);
            }
            return Ok(new { success = true });
        }

        public class CancelOrderInput
        {
            public string LyDoHuy { get; set; } = string.Empty;
        }

        [HttpPost("orders/{id:int}/cancel")]
        public async Task<IActionResult> CancelOrder(int id, [FromBody] CancelOrderInput? input)
        {
            var order = await _context.DonHangs
                .Include(x => x.KhachHang)
                .Include(x => x.ChiTietDonHangs)
                    .ThenInclude(x => x.SanPham)
                .FirstOrDefaultAsync(x => x.MaDH == id);
            if (order == null) return NotFound(new { message = "Không tìm thấy đơn hàng." });

            var phone = NormalizePhone(Request.Query["phone"].FirstOrDefault());
            if (!string.IsNullOrWhiteSpace(phone) && !string.Equals(order.KhachHang?.SoDienThoai, phone, StringComparison.OrdinalIgnoreCase))
                return Forbid();

            if (!(order.TrangThai == "Chờ xác nhận" || order.TrangThai == "Chờ thanh toán QR"))
                return BadRequest(new { message = "Đơn hàng này không thể hủy ở thời điểm hiện tại." });

            if (order.TrangThai == "Đã hủy")
                return Ok(new { message = "Đơn hàng đã ở trạng thái hủy.", maDH = order.MaDH, trangThai = order.TrangThai });

            order.TrangThai = "Đã hủy";
            order.LyDoHuy = string.IsNullOrWhiteSpace(input?.LyDoHuy) ? "Khách hàng yêu cầu hủy đơn hàng." : input!.LyDoHuy.Trim();

            var inventoryState = await GetOrderInventoryStateAsync(order.MaDH, order);
            if (inventoryState.StockDeducted && !inventoryState.RestockedOnCancel)
            {
                foreach (var item in order.ChiTietDonHangs)
                {
                    var product = item.SanPham ?? await _context.SanPhams.FindAsync(item.MaSP);
                    if (product != null)
                    {
                        product.SoLuongTon += item.SoLuong;
                        product.TrangThai = product.SoLuongTon > 0 ? "Còn hàng" : "Hết hàng";
                    }
                }
                await SaveOrderInventoryStateAsync(order.MaDH, false, true);
            }

            var payment = await _context.ThanhToans.Where(x => x.MaDH == order.MaDH).OrderByDescending(x => x.MaTT).FirstOrDefaultAsync();
            if (payment != null && payment.TrangThai != "Đã thanh toán")
            {
                payment.TrangThai = order.LoaiThanhToan == "QR" ? "Đã hủy" : payment.TrangThai;
            }

            _context.LichSuDonHangs.Add(new LichSuDonHang
            {
                MaDH = order.MaDH,
                TrangThai = order.TrangThai,
                ThoiGian = DateTime.Now,
                GhiChu = order.LyDoHuy
            });
            _context.ThongBaos.Add(new ThongBao
            {
                MaKH = order.MaKH,
                MaDH = order.MaDH,
                TieuDe = "Đơn hàng đã hủy",
                NoiDung = $"Đơn hàng LYN{order.MaDH:000000} đã được hủy. {order.LyDoHuy}",
                Loai = "DonHang",
                DaDoc = false,
                NgayTao = DateTime.Now
            });

            await _context.SaveChangesAsync();
            try { await SendOrderEmailAsync(order.MaDH, "Đơn hàng đã hủy", false); } catch { }
            var dto = await BuildOrderDto(order.MaDH);
            if (dto != null)
            {
                return Ok(dto);
            }

            return Ok(new { success = true, message = "Đã hủy đơn hàng." });
        }

        [HttpGet("orders/by-phone/{phone}")]
        public async Task<IActionResult> GetOrdersByPhone(string phone)
        {
            var normalized = NormalizePhone(phone);
            var orders = await _context.DonHangs
                .Include(x => x.KhachHang)
                .Where(x => x.KhachHang != null && x.KhachHang.SoDienThoai == normalized)
                .OrderByDescending(x => x.NgayDat)
                .Select(x => x.MaDH)
                .ToListAsync();

            var result = new List<OrderDto>();
            foreach (var id in orders)
            {
                try
                {
                    var dto = await BuildOrderDto(id);
                    if (dto == null) continue;
                    result.Add(dto);
                }
                catch
                {
                    // Không để một đơn hàng lỗi làm hỏng toàn bộ danh sách theo dõi đơn hàng.
                    continue;
                }
            }

            return Ok(result);
        }

        private async Task<OrderDto?> BuildOrderDto(int maDh)
        {
            var order = await _context.DonHangs
                .Include(x => x.KhachHang)
                .Include(x => x.DiaChiGiaoHang)
                .Include(x => x.KhuyenMai)
                .Include(x => x.ChiTietDonHangs)
                    .ThenInclude(x => x.SanPham)
                        .ThenInclude(x => x.NhaCungCap)
                .Include(x => x.ChiTietDonHangs)
                    .ThenInclude(x => x.SanPham)
                        .ThenInclude(x => x.LoaiSanPham)
                .Include(x => x.NhanVien)
                .FirstOrDefaultAsync(x => x.MaDH == maDh);

            if (order == null) return null;

            try
            {
                await SyncExpiredQrOrderAsync(order);
            }
            catch
            {
                // Vẫn cố gắng trả DTO để trang theo dõi đơn hàng không bị trống.
            }

            var items = order.ChiTietDonHangs?.ToList() ?? new List<ChiTietDonHang>();

            var payment = await _context.ThanhToans
                .Where(x => x.MaDH == maDh)
                .OrderByDescending(x => x.MaTT)
                .Select(x => x.PhuongThuc)
                .FirstOrDefaultAsync() ?? order.LoaiThanhToan ?? "COD";

            OrderPaymentQrDto? qr = null;
            try
            {
                qr = await BuildOrderPaymentQrDto(maDh);
            }
            catch
            {
                qr = null;
            }

            var subtotal = items.Sum(x => x.DonGia * x.SoLuong);
            var deliveryLabel = ExtractDeliveryLabelFromNote(order.DiaChiGiaoHang?.GhiChu);
            var plainNote = ExtractPlainNote(order.DiaChiGiaoHang?.GhiChu);
            decimal expectedShippingFee = subtotal >= 300000m ? 0m : 15000m;
            decimal shippingFee = expectedShippingFee;
            decimal discountAmount;

            if (order.KhuyenMai != null && order.KhuyenMai.PhanTramGiam > 0)
            {
                discountAmount = Math.Min(subtotal, Math.Round(subtotal * order.KhuyenMai.PhanTramGiam / 100m, 0));
            }
            else
            {
                discountAmount = Math.Max(0m, subtotal + expectedShippingFee - order.TongTien);
                if (discountAmount > subtotal + expectedShippingFee)
                {
                    discountAmount = 0m;
                }
            }

            return new OrderDto
            {
                Id = order.MaDH,
                Code = $"LYN{order.MaDH:000000}",
                CreatedAt = order.NgayDat.ToString("o"),
                CreatedAtText = order.NgayDat.ToString("dd/MM/yyyy HH:mm"),
                Receiver = order.KhachHang?.TenKH ?? string.Empty,
                Phone = order.KhachHang?.SoDienThoai ?? string.Empty,
                Address = order.DiaChiGiaoHang?.DiaChi ?? order.KhachHang?.DiaChi ?? string.Empty,
                Payment = payment,
                DeliveryLabel = string.IsNullOrWhiteSpace(deliveryLabel) ? "Hôm nay 15:00 - 18:00" : deliveryLabel,
                Note = plainNote,
                Total = order.TongTien,
                Subtotal = subtotal,
                ShippingFee = shippingFee,
                DiscountAmount = discountAmount,
                AppliedPromoCode = order.KhuyenMai?.MaCode ?? string.Empty,
                Status = order.TrangThai,
                StatusText = GetStatusText(order.TrangThai),
                CanCancel = order.TrangThai == "Chờ xác nhận" || order.TrangThai == "Chờ thanh toán QR",
                IsPaid = await _context.ThanhToans.AnyAsync(x => x.MaDH == order.MaDH && x.TrangThai == "Đã thanh toán"),
                QrCodeUrl = qr?.QrCodeUrl ?? string.Empty,
                QrTransferContent = qr?.TransferContent ?? string.Empty,
                QrBankName = qr?.BankName ?? string.Empty,
                QrBankAccount = qr?.BankAccount ?? string.Empty,
                QrAccountName = qr?.AccountName ?? string.Empty,
                QrExpiresAt = qr?.ExpiresAt ?? string.Empty,
                QrRemainingSeconds = qr?.RemainingSeconds ?? 0,
                QrExpired = qr?.IsExpired ?? false,
                CancelReason = order.LyDoHuy ?? string.Empty,
                Items = items.Select(x => new OrderItemDto
                {
                    Id = x.MaSP,
                    Name = x.SanPham?.TenSP ?? string.Empty,
                    Img = NormalizeImagePath(x.SanPham?.HinhAnh),
                    Brand = x.SanPham?.NhaCungCap?.TenNCC ?? string.Empty,
                    Unit = "Sản phẩm",
                    Price = x.DonGia,
                    Qty = x.SoLuong
                }).ToList()
            };
        }

        private async Task<CartDto?> BuildCartDto(int maGh, string? phone = null)
        {
            var items = await _context.ChiTietGioHangs
                .Where(x => x.MaGH == maGh)
                .Include(x => x.SanPham)
                    .ThenInclude(x => x.NhaCungCap)
                .OrderBy(x => x.MaCTGH)
                .ToListAsync();

            var cart = await _context.GioHangs.FirstOrDefaultAsync(x => x.MaGH == maGh);
            if (cart == null) return null;

            var customer = await _context.KhachHangs.FirstOrDefaultAsync(x => x.MaKH == cart.MaKH);
            var resultItems = items.Select(x => new CartItemDto
            {
                Id = x.MaSP,
                Name = x.SanPham?.TenSP ?? string.Empty,
                Img = NormalizeImagePath(x.SanPham?.HinhAnh),
                Brand = x.SanPham?.NhaCungCap?.TenNCC ?? string.Empty,
                Unit = "Sản phẩm",
                Price = x.SanPham?.Gia ?? 0,
                Qty = x.SoLuong,
                LineTotal = (x.SanPham?.Gia ?? 0) * x.SoLuong
            }).ToList();

            return new CartDto
            {
                CartId = maGh,
                CustomerId = cart.MaKH,
                Phone = phone ?? customer?.SoDienThoai ?? string.Empty,
                TotalQty = resultItems.Sum(x => x.Qty),
                TotalAmount = resultItems.Sum(x => x.LineTotal),
                Items = resultItems
            };
        }

        private async Task<KhachHang?> GetCustomerByPhone(string? phone)
        {
            var normalized = NormalizePhone(phone);
            if (string.IsNullOrWhiteSpace(normalized)) return null;
            return await _context.KhachHangs.FirstOrDefaultAsync(x => x.SoDienThoai == normalized);
        }

        private async Task<KhachHang> EnsureCustomerByPhone(string? phone)
        {
            var normalized = NormalizePhone(phone);
            if (string.IsNullOrWhiteSpace(normalized))
                throw new InvalidOperationException("Số điện thoại không hợp lệ.");

            var customer = await _context.KhachHangs.FirstOrDefaultAsync(x => x.SoDienThoai == normalized);
            if (customer != null) return customer;

            customer = new KhachHang
            {
                TenKH = normalized,
                SoDienThoai = normalized,
                Email = string.Empty,
                DiaChi = string.Empty
            };
            _context.KhachHangs.Add(customer);
            await _context.SaveChangesAsync();
            return customer;
        }

        private async Task<GioHang> EnsureCart(int maKh)
        {
            var cart = await _context.GioHangs.FirstOrDefaultAsync(x => x.MaKH == maKh);
            if (cart != null) return cart;

            cart = new GioHang { MaKH = maKh };
            _context.GioHangs.Add(cart);
            await _context.SaveChangesAsync();
            return cart;
        }

        private static ProductDto ToProductDto(SanPham x)
        {
            return new ProductDto
            {
                Id = x.MaSP,
                Name = x.TenSP,
                Price = x.Gia,
                Stock = x.SoLuongTon,
                IsOutOfStock = x.SoLuongTon <= 0 || string.Equals(x.TrangThai, "Hết hàng", StringComparison.OrdinalIgnoreCase),
                Img = NormalizeImagePath(x.HinhAnh),
                Brand = x.NhaCungCap?.TenNCC ?? string.Empty,
                Unit = x.LoaiSanPham?.TenLoai ?? "Sản phẩm",
                Desc = !string.IsNullOrWhiteSpace(x.MoTa) ? x.MoTa! : $"{x.TenSP} thuộc danh mục {x.LoaiSanPham?.TenLoai}.",
                ProductInfo = !string.IsNullOrWhiteSpace(x.MoTa) ? x.MoTa! : $"Thương hiệu {x.NhaCungCap?.TenNCC}, danh mục {x.LoaiSanPham?.TenLoai}.",
                CategoryId = NormalizeSlug(x.LoaiSanPham?.TenLoai),
                CategoryName = x.LoaiSanPham?.TenLoai ?? string.Empty
            };
        }

        private static string NormalizeSlug(string? value)
        {
            value ??= string.Empty;
            var slug = value.Trim().ToLowerInvariant();
            slug = Regex.Replace(slug.Normalize(System.Text.NormalizationForm.FormD), "\\p{Mn}", string.Empty);
            slug = slug.Replace('đ', 'd');
            slug = Regex.Replace(slug, "[^a-z0-9]+", "-").Trim('-');
            return slug;
        }

        private async Task<List<PromotionAvailableDto>> BuildPromotionOptionsAsync(decimal orderAmount, string? phone = null)
        {
            var now = DateTime.Now;
            var paidTotal = await GetPaidTotalByPhoneAsync(phone);
            var promotions = await _context.KhuyenMais
                .Where(x => x.TrangThai == "Hoạt động" && x.NgayBatDau <= now && x.NgayKetThuc >= now)
                .OrderByDescending(x => x.PhanTramGiam)
                .ThenBy(x => x.MaKM)
                .ToListAsync();

            var result = promotions.Select(x =>
            {
                var minOrder = ExtractMinimumOrderAmount(x.MoTa);
                var hasStock = x.SoLuong == null || x.SoLuong > 0;
                var requiresVip = ((x.MoTa ?? string.Empty).Contains("khách hàng thân thiết", StringComparison.OrdinalIgnoreCase) || ((x.MaCode ?? string.Empty).ToUpperInvariant() == "GIAM20"));
                var meetsVip = !requiresVip || paidTotal >= 15000000m;
                var meetsAmount = orderAmount >= minOrder && meetsVip;
                var discount = meetsAmount ? Math.Round(orderAmount * x.PhanTramGiam / 100m, 0) : 0;

                var message = x.MoTa ?? string.Empty;
                if (!hasStock)
                {
                    message = "Mã đã hết lượt sử dụng.";
                }
                else if (!meetsAmount)
                {
                    message = requiresVip && paidTotal < 15000000m ? "Chỉ áp dụng cho khách hàng có tổng mua thành công từ 15.000.000đ" : $"Chỉ áp dụng cho đơn từ {minOrder:N0}đ";
                }
                else if (string.IsNullOrWhiteSpace(message))
                {
                    message = $"Đủ điều kiện áp dụng. Giảm {discount:N0}đ";
                }

                return new PromotionAvailableDto
                {
                    PromotionId = x.MaKM,
                    Code = (x.MaCode ?? string.Empty).Trim().ToUpperInvariant(),
                    Name = x.TenKM ?? string.Empty,
                    Description = x.MoTa ?? $"Giảm {x.PhanTramGiam}% cho đơn đủ điều kiện",
                    Percent = x.PhanTramGiam,
                    DiscountAmount = discount,
                    MinOrderAmount = minOrder,
                    RemainingQuantity = x.SoLuong ?? 9999,
                    Eligible = hasStock && meetsAmount,
                    Message = message
                };
            }).Where(x => !string.IsNullOrWhiteSpace(x.Code)).ToList();

            var best = result.Where(x => x.Eligible && x.DiscountAmount > 0)
                .OrderByDescending(x => x.DiscountAmount)
                .ThenByDescending(x => x.Percent)
                .ThenBy(x => x.Code)
                .FirstOrDefault();

            foreach (var item in result)
            {
                item.IsBest = best != null && item.Code == best.Code;
            }

            return result;
        }

        private async Task<PromotionValidateResponse> ResolvePromotionAsync(string? code, decimal orderAmount, bool autoApplyBest, string? phone = null)
        {
            var promotions = await BuildPromotionOptionsAsync(orderAmount, phone);
            if (!promotions.Any())
            {
                return new PromotionValidateResponse
                {
                    Valid = false,
                    Message = "Hiện chưa có mã khuyến mãi khả dụng."
                };
            }

            var normalized = (code ?? string.Empty).Trim().ToUpperInvariant();
            PromotionAvailableDto? matched = null;

            if (!string.IsNullOrWhiteSpace(normalized))
            {
                matched = promotions.FirstOrDefault(x => x.Code == normalized);
                if (matched == null)
                {
                    return new PromotionValidateResponse
                    {
                        Valid = false,
                        Code = normalized,
                        Message = "Mã khuyến mãi không hợp lệ."
                    };
                }

                if (!matched.Eligible || matched.DiscountAmount <= 0)
                {
                    return new PromotionValidateResponse
                    {
                        Valid = false,
                        Code = matched.Code,
                        PromotionId = matched.PromotionId,
                        Name = matched.Name,
                        Percent = matched.Percent,
                        Message = matched.Message
                    };
                }
            }
            else if (autoApplyBest)
            {
                matched = promotions.FirstOrDefault(x => x.IsBest && x.Eligible && x.DiscountAmount > 0);
                if (matched == null)
                {
                    return new PromotionValidateResponse
                    {
                        Valid = false,
                        Message = "Đơn hàng chưa có mã khuyến mãi phù hợp."
                    };
                }
            }
            else
            {
                return new PromotionValidateResponse
                {
                    Valid = false,
                    Message = "Chưa nhập mã khuyến mãi."
                };
            }

            return new PromotionValidateResponse
            {
                Valid = true,
                Code = matched.Code,
                PromotionId = matched.PromotionId,
                Name = matched.Name,
                Percent = matched.Percent,
                DiscountAmount = matched.DiscountAmount,
                Message = matched.IsBest && string.IsNullOrWhiteSpace(normalized)
                    ? $"Đã tự áp dụng mã tốt nhất: {matched.Code}."
                    : matched.Message,
                AutoApplied = string.IsNullOrWhiteSpace(normalized)
            };
        }

        private string BuildRawQrImageUrl(DonHang order, string transferContent)
        {
            return $"https://img.vietqr.io/image/{_emailSettings.VietQrBankId}-{_emailSettings.VietQrAccountNo}-compact2.png?amount={Math.Round(order.TongTien, 0)}&addInfo={Uri.EscapeDataString(transferContent)}&accountName={Uri.EscapeDataString(_emailSettings.VietQrAccountName)}";
        }

        private async Task<OrderPaymentQrDto?> BuildOrderPaymentQrDto(int orderId)
        {
            var order = await _context.DonHangs.FirstOrDefaultAsync(x => x.MaDH == orderId);
            if (order == null) return null;
            await SyncExpiredQrOrderAsync(order);
            if (!string.Equals(order.LoaiThanhToan, "QR", StringComparison.OrdinalIgnoreCase)) return null;

            var expiresAt = order.HanThanhToan ?? order.NgayDat.AddMinutes(1);
            var remaining = Math.Max(0, (int)Math.Floor((expiresAt - DateTime.Now).TotalSeconds));
            var transferContent = $"LYN{order.MaDH:000000}";
            var rawQrUrl = $"https://img.vietqr.io/image/{_emailSettings.VietQrBankId}-{_emailSettings.VietQrAccountNo}-compact2.png?amount={Math.Round(order.TongTien, 0)}&addInfo={Uri.EscapeDataString(transferContent)}&accountName={Uri.EscapeDataString(_emailSettings.VietQrAccountName)}";
            var qrUrl = $"/api/store/orders/{order.MaDH}/payment-qr-image?ts={DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";

            return new OrderPaymentQrDto
            {
                OrderId = order.MaDH,
                OrderCode = transferContent,
                Amount = order.TongTien,
                QrCodeUrl = qrUrl,
                TransferContent = transferContent,
                BankName = _emailSettings.VietQrBankName,
                BankAccount = _emailSettings.VietQrAccountNo,
                AccountName = _emailSettings.VietQrAccountName,
                ExpiresAt = expiresAt.ToString("o"),
                RemainingSeconds = remaining,
                IsExpired = remaining <= 0 || order.TrangThai == "Hết hạn thanh toán" || order.TrangThai == "Đã hủy",
                Status = order.TrangThai
            };
        }

        private async Task SyncExpiredQrOrderAsync(DonHang order, bool forceExpire = false)
        {
            if (order == null) return;
            if (!string.Equals(order.LoaiThanhToan, "QR", StringComparison.OrdinalIgnoreCase)) return;
            if (!string.Equals(order.TrangThai, "Chờ thanh toán QR", StringComparison.OrdinalIgnoreCase)) return;

            var expiresAt = order.HanThanhToan ?? order.NgayDat.AddMinutes(1);
            if (!forceExpire && expiresAt > DateTime.Now) return;

            if (order.ChiTietDonHangs == null || !order.ChiTietDonHangs.Any())
            {
                order.ChiTietDonHangs = await _context.ChiTietDonHangs
                    .Where(x => x.MaDH == order.MaDH)
                    .Include(x => x.SanPham)
                    .ToListAsync();
            }

            order.HanThanhToan ??= expiresAt;
            order.TrangThai = "Đã hủy";
            order.LyDoHuy = string.IsNullOrWhiteSpace(order.LyDoHuy)
                ? "Đơn hàng hủy vì quá thời hạn thanh toán QR"
                : order.LyDoHuy;

            var inventoryState = await GetOrderInventoryStateAsync(order.MaDH, order);
            if (inventoryState.StockDeducted && !inventoryState.RestockedOnCancel)
            {
                foreach (var item in order.ChiTietDonHangs ?? Enumerable.Empty<ChiTietDonHang>())
                {
                    var product = item.SanPham ?? await _context.SanPhams.FindAsync(item.MaSP);
                    if (product != null)
                    {
                        product.SoLuongTon += item.SoLuong;
                        product.TrangThai = product.SoLuongTon > 0 ? "Còn hàng" : "Hết hàng";
                    }
                }

                await SaveOrderInventoryStateAsync(order.MaDH, false, true);
            }

            var payment = await _context.ThanhToans
                .Where(x => x.MaDH == order.MaDH)
                .OrderByDescending(x => x.MaTT)
                .FirstOrDefaultAsync();

            if (payment != null && !string.Equals(payment.TrangThai, "Đã thanh toán", StringComparison.OrdinalIgnoreCase))
            {
                payment.TrangThai = "Chưa thanh toán";
            }

            var hasHistory = await _context.LichSuDonHangs.AnyAsync(x =>
                x.MaDH == order.MaDH &&
                x.TrangThai == "Đã hủy" &&
                x.GhiChu == order.LyDoHuy);

            if (!hasHistory)
            {
                _context.LichSuDonHangs.Add(new LichSuDonHang
                {
                    MaDH = order.MaDH,
                    TrangThai = order.TrangThai,
                    ThoiGian = DateTime.Now,
                    GhiChu = order.LyDoHuy
                });
            }

            var hasNotification = await _context.ThongBaos.AnyAsync(x =>
                x.MaDH == order.MaDH &&
                x.TieuDe == "Đơn hàng đã hủy" &&
                x.NoiDung.Contains("quá thời hạn thanh toán QR"));

            if (!hasNotification)
            {
                _context.ThongBaos.Add(new ThongBao
                {
                    MaKH = order.MaKH,
                    MaDH = order.MaDH,
                    TieuDe = "Đơn hàng đã hủy",
                    NoiDung = $"Đơn hàng LYN{order.MaDH:000000} đã bị hủy vì quá thời hạn thanh toán QR.",
                    Loai = "DonHang",
                    DaDoc = false,
                    NgayTao = DateTime.Now
                });
            }

            await _context.SaveChangesAsync();

            try
            {
                await SendOrderEmailAsync(order.MaDH, "Đơn hàng đã hủy", false);
            }
            catch
            {
            }
        }

        private async Task SendOrderEmailAsync(int orderId, string subjectPrefix, bool includeQrHint)
        {
            var order = await _context.DonHangs
                .Include(x => x.KhachHang)
                .Include(x => x.DiaChiGiaoHang)
                .Include(x => x.KhuyenMai)
                .Include(x => x.ChiTietDonHangs)
                    .ThenInclude(x => x.SanPham)
                .FirstOrDefaultAsync(x => x.MaDH == orderId);
            if (order == null || string.IsNullOrWhiteSpace(order.KhachHang?.Email)) return;

            var body = _orderEmailTemplateService.BuildOrderEmailHtml(order, subjectPrefix, includeQrHint);
            await _emailService.SendAsync(order.KhachHang?.Email, $"{subjectPrefix} - LYN{order.MaDH:000000} - LYN Mart", body);
        }

        private async Task ApplyStockForOrderIfNeededAsync(DonHang order)
        {
            foreach (var item in order.ChiTietDonHangs)
            {
                var product = item.SanPham ?? await _context.SanPhams.FirstOrDefaultAsync(x => x.MaSP == item.MaSP);
                if (product == null) continue;
                var targetStock = Math.Max(0, product.SoLuongTon - item.SoLuong);
                product.SoLuongTon = targetStock;
                product.TrangThai = product.SoLuongTon > 0 ? "Còn hàng" : "Hết hàng";
            }
        }


        private async Task<decimal> GetPaidTotalByPhoneAsync(string? phone)
        {
            var normalized = NormalizePhone(phone);
            if (string.IsNullOrWhiteSpace(normalized)) return 0;
            return await (from dh in _context.DonHangs
                          join kh in _context.KhachHangs on dh.MaKH equals kh.MaKH
                          join tt in _context.ThanhToans on dh.MaDH equals tt.MaDH
                          where kh.SoDienThoai == normalized && tt.TrangThai == "Đã thanh toán"
                          select dh.TongTien).SumAsync();
        }

        private static int ParseOrderCode(params string?[] values)
        {
            foreach (var raw in values)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                var match = Regex.Match(raw.ToUpperInvariant(), @"(?:LYN|DH|ORDER)?(\d{1,12})");
                if (match.Success && int.TryParse(match.Groups[1].Value, out var id)) return id;
            }
            return 0;
        }

        private static string NormalizePhone(string? phone)
        {
            var normalized = Regex.Replace((phone ?? string.Empty).Trim(), @"\s+", string.Empty);
            return normalized;
        }

        private static string NormalizePaymentMethod(string? payment)
        {
            var value = (payment ?? string.Empty).Trim().ToLowerInvariant();

            return value switch
            {
                "cod" => "COD",
                "cash" => "COD",
                "tien mat" => "COD",
                "thanh toán khi nhận hàng" => "COD",
                "thanh toan khi nhan hang" => "COD",
                "momo" => "Momo",
                "ví điện tử" => "Momo",
                "vi dien tu" => "Momo",
                "vnpay" => "VNPay",
                "qr" => "QR",
                "chuyển khoản" => "Chuyển khoản",
                "chuyen khoan" => "Chuyển khoản",
                "chuyển khoản ngân hàng" => "Chuyển khoản",
                "chuyen khoan ngan hang" => "Chuyển khoản",
                "bank" => "Chuyển khoản",
                "banking" => "Chuyển khoản",
                "qr ngân hàng" => "QR",
                "qr ngan hang" => "QR",
                _ => "COD"
            };
        }

        private static decimal ExtractMinimumOrderAmount(string? text)
        {
            if (string.IsNullOrWhiteSpace(text)) return 0;
            var match = Regex.Match(text, @"(?:từ|tu)\s*([\d\.,]+)", RegexOptions.IgnoreCase);
            if (!match.Success) return 0;
            var digits = Regex.Replace(match.Groups[1].Value, @"\D", string.Empty);
            return decimal.TryParse(digits, out var value) ? value : 0;
        }

        private static string NormalizeImagePath(string? image)
        {
            if (string.IsNullOrWhiteSpace(image)) return "/images/download (9).jpg";
            if (image.StartsWith("http", StringComparison.OrdinalIgnoreCase)) return image;
            if (image.StartsWith("/")) return image;
            return "/images/" + image.TrimStart('/');
        }

        private static string BuildPersistedOrderNote(string note, string deliveryLabel)
        {
            var normalizedNote = (note ?? string.Empty).Trim();
            var normalizedDelivery = string.IsNullOrWhiteSpace(deliveryLabel) ? "Hôm nay 15:00 - 18:00" : deliveryLabel.Trim();
            return string.IsNullOrWhiteSpace(normalizedNote)
                ? $"[DELIVERY]{normalizedDelivery}[/DELIVERY]"
                : $"[DELIVERY]{normalizedDelivery}[/DELIVERY] {normalizedNote}";
        }

        private static string ExtractDeliveryLabelFromNote(string? note)
        {
            return OrderEmailTemplateService.ExtractDeliveryLabel(note);
        }

        private static string ExtractPlainNote(string? note)
        {
            return OrderEmailTemplateService.ExtractPlainNote(note);
        }

        private static string BuildFullAddress(CreateOrderRequest request)
        {
            return string.Join(", ", new[] { request.Address, request.Ward, request.District, request.City }.Where(x => !string.IsNullOrWhiteSpace(x)));
        }

        private static string GetStatusText(string? status)
        {
            return status switch
            {
                "Chờ xác nhận" => "Đơn hàng đang chờ xác nhận",
                "Đã xác nhận" => "Đơn hàng đã được xác nhận",
                "Đang chuẩn bị" => "Đơn hàng đang được chuẩn bị",
                "Đang giao" => "Đơn hàng đang được giao",
                "Đã giao" => "Đơn hàng đã giao thành công",
                "Chờ thanh toán QR" => "Đơn hàng đang chờ thanh toán QR",
                "Hết hạn thanh toán" => "Đơn hàng đã hết hạn thanh toán",
                "Đã hủy" => !string.IsNullOrWhiteSpace(status) ? "Đơn hàng đã bị hủy" : "Đơn hàng đã bị hủy",
                _ => "Đang xử lý"
            };
        }

    }
}