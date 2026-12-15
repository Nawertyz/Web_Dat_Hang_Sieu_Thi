using APIBTL.Models;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace APIBTL.Services
{
    public class JwtTokenService
    {
        private readonly IConfiguration _configuration;

        private readonly SymmetricSecurityKey _signingKey;

        public JwtTokenService(IConfiguration configuration, SymmetricSecurityKey signingKey)
        {
            _configuration = configuration;
            _signingKey = signingKey;
        }

        public string GenerateToken(string username, string role, int? maKh = null, int? maNv = null)
        {
            var issuer = _configuration["Jwt:Issuer"] ?? "LYNMart";
            var audience = _configuration["Jwt:Audience"] ?? "LYNMartUsers";

            var claims = new List<Claim>
            {
                new(ClaimTypes.Name, username),
                new(ClaimTypes.Role, role),
            };

            if (maKh.HasValue) claims.Add(new Claim("MaKH", maKh.Value.ToString()));
            if (maNv.HasValue) claims.Add(new Claim("MaNV", maNv.Value.ToString()));

            var creds = new SigningCredentials(_signingKey, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: issuer,
                audience: audience,
                claims: claims,
                expires: DateTime.Now.AddHours(8),
                signingCredentials: creds);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}
