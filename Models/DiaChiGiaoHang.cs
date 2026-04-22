using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("DiaChiGiaoHang")]
    public class DiaChiGiaoHang
    {
        [Key]
        public int MaDC { get; set; }

        public int MaKH { get; set; }
        [ForeignKey("MaKH")]
        public KhachHang KhachHang { get; set; }

        public string DiaChi { get; set; }
        public string? GhiChu { get; set; }
    }
}
