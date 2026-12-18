using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("ThanhToan")]
    public class ThanhToan
    {
        [Key]
        public int MaTT { get; set; }

        public int MaDH { get; set; }
        [ForeignKey("MaDH")]
        public DonHang DonHang { get; set; }

        public int? MaNV { get; set; }
        [ForeignKey("MaNV")]
        public NhanVien? NhanVien { get; set; }

        public string PhuongThuc { get; set; }
        public string TrangThai { get; set; }
        public DateTime? NgayThanhToan { get; set; }
    }
}
