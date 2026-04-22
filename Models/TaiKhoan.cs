using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("TaiKhoan")]
    public class TaiKhoan
    {
        [Key]
        public string Username { get; set; }
        public string Password { get; set; }
        public string Role { get; set; }
        public DateTime NgayTao { get; set; }

        public int? MaKH { get; set; }
        [ForeignKey("MaKH")]
        public KhachHang? KhachHang { get; set; }

        public int? MaNV { get; set; }
        [ForeignKey("MaNV")]
        public NhanVien? NhanVien { get; set; }
    }
}
