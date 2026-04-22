using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("LichSuDonHang")]
    public class LichSuDonHang
    {
        [Key]
        public int MaLS { get; set; }

        public int MaDH { get; set; }
        [ForeignKey("MaDH")]
        public DonHang DonHang { get; set; }

        public string TrangThai { get; set; }
        public DateTime ThoiGian { get; set; }
        public string? GhiChu { get; set; }

        public int? MaNV { get; set; }
        [ForeignKey("MaNV")]
        public NhanVien? NhanVien { get; set; }
    }
}
