using APIBTL.Data;
using APIBTL.Models;
using APIBTL.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Data.Common;

namespace APIBTL.Controllers
{
    [Route("api/auth")]
    [ApiController]
    public class AuthController : ControllerBase
    {
        private readonly MyDbContext _context;
        private readonly JwtTokenService _jwtTokenService;

        public AuthController(MyDbContext context, JwtTokenService jwtTokenService)
        {
            _context = context;
            _jwtTokenService = jwtTokenService;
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

        [HttpPost("login")]
        public async Task<IActionResult> Login(TaiKhoan model)
        {
            if (string.IsNullOrWhiteSpace(model.Username) || string.IsNullOrWhiteSpace(model.Password))
                return BadRequest(new { message = "Thiếu tên đăng nhập hoặc mật khẩu." });

            var adminAccount = await _context.TaiKhoans.FirstOrDefaultAsync(x => x.Username == "admin" || x.Role == "Admin");
            var adminPassword = adminAccount?.Password ?? "123456";
            if (string.Equals(model.Username.Trim(), "admin", StringComparison.OrdinalIgnoreCase) && model.Password == adminPassword)
            {
                if (adminAccount != null && adminAccount.MaNV.HasValue)
                {
                    var adminStatus = await QueryTableAsync("SELECT IsLocked FROM AdminEmployeePermission WHERE MaNV = @id", ("@id", adminAccount.MaNV.Value));
                    if (TableHasRow(adminStatus) && GetBool(adminStatus.Rows[0], "IsLocked"))
                        return Unauthorized(new { message = "Tài khoản đã bị khóa." });
                }
                var adminToken = _jwtTokenService.GenerateToken("admin", "Admin", adminAccount?.MaKH, adminAccount?.MaNV);
                return Ok(new { token = adminToken, username = "admin", role = "Admin" });
            }

            var user = await _context.TaiKhoans
                .Include(x => x.KhachHang)
                .Include(x => x.NhanVien)
                .FirstOrDefaultAsync(x => x.Username == model.Username && x.Password == model.Password);

            if (user == null) return Unauthorized(new { message = "Tên đăng nhập hoặc mật khẩu không đúng." });

            if (user.MaKH.HasValue)
            {
                var customerStatus = await QueryTableAsync("SELECT IsLocked, Reason FROM AdminCustomerStatus WHERE MaKH = @id", ("@id", user.MaKH.Value));
                if (TableHasRow(customerStatus) && GetBool(customerStatus.Rows[0], "IsLocked"))
                {
                    var reason = customerStatus.Rows[0].Table.Columns.Contains("Reason") && customerStatus.Rows[0]["Reason"] != DBNull.Value ? Convert.ToString(customerStatus.Rows[0]["Reason"]) : string.Empty;
                    return Unauthorized(new { message = string.IsNullOrWhiteSpace(reason) ? "Tài khoản đã bị khóa." : $"Tài khoản đã bị khóa. Lý do: {reason}" });
                }
            }
            if (user.MaNV.HasValue)
            {
                var employeeStatus = await QueryTableAsync("SELECT IsLocked FROM AdminEmployeePermission WHERE MaNV = @id", ("@id", user.MaNV.Value));
                if (TableHasRow(employeeStatus) && GetBool(employeeStatus.Rows[0], "IsLocked"))
                    return Unauthorized(new { message = "Tài khoản đã bị khóa." });
            }

            var role = user.NhanVien != null ? "NhanVien" : (string.IsNullOrWhiteSpace(user.Role) ? "KhachHang" : user.Role);
            var token = _jwtTokenService.GenerateToken(user.Username, role, user.MaKH, user.MaNV);
            return Ok(new { token, username = user.Username, role });
        }
    }
}
