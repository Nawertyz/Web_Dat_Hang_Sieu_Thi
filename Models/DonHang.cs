using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("DonHang")]
    public class DonHang
    {
        [Key]
        public int MaDH { get; set; }

        public int MaKH { get; set; }
        [ForeignKey("MaKH")]
        public KhachHang KhachHang { get; set; }

        public int? MaNV { get; set; }
        [ForeignKey("MaNV")]
        public NhanVien? NhanVien { get; set; }

        public DateTime NgayDat { get; set; }
        public string TrangThai { get; set; }
        public decimal TongTien { get; set; }

        public int? MaKM { get; set; }

        public string LoaiThanhToan { get; set; } = "COD";
        public DateTime? HanThanhToan { get; set; }
        public string? LyDoHuy { get; set; }
        [ForeignKey("MaKM")]
        public KhuyenMai? KhuyenMai { get; set; }

        public int MaDC { get; set; }
        [ForeignKey("MaDC")]
        public DiaChiGiaoHang DiaChiGiaoHang { get; set; }
        public ICollection<ChiTietDonHang> ChiTietDonHangs { get; set; }
    }
}
