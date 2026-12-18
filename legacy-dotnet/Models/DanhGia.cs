using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("DanhGia")]
    public class DanhGia
    {
        [Key]
        public int MaDG { get; set; }

        public int MaKH { get; set; }
        [ForeignKey("MaKH")]
        public KhachHang KhachHang { get; set; }

        public int MaSP { get; set; }
        [ForeignKey("MaSP")]
        public SanPham SanPham { get; set; }

        public int SoSao { get; set; }
        public string? NoiDung { get; set; }
    }
}
