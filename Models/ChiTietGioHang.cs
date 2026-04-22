using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("ChiTietGioHang")]
    public class ChiTietGioHang
    {
        [Key]
        public int MaCTGH { get; set; }

        public int MaGH { get; set; }
        [ForeignKey("MaGH")]
        public GioHang GioHang { get; set; }

        public int MaSP { get; set; }
        [ForeignKey("MaSP")]
        public SanPham SanPham { get; set; }

        public int SoLuong { get; set; }
    }
}
