using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("KhuyenMai")]
    public class KhuyenMai
    {
        [Key]
        public int MaKM { get; set; }
        public string TenKM { get; set; } = string.Empty;
        public string MaCode { get; set; } = string.Empty;
        public int PhanTramGiam { get; set; }
        public DateTime NgayBatDau { get; set; }
        public DateTime NgayKetThuc { get; set; }
        public int? SoLuong { get; set; }
        public string TrangThai { get; set; } = "Hoạt động";
        public string? MoTa { get; set; }
    }
}
