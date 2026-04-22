using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("SanPham")]
    public class SanPham
    {
        [Key]
        public int MaSP { get; set; }
        public string TenSP { get; set; }
        public decimal Gia { get; set; }
        public int SoLuongTon { get; set; }
        public string TrangThai { get; set; }
        public string HinhAnh { get; set; }
        public string? MoTa { get; set; }

        public int MaLoai { get; set; }
        [ForeignKey("MaLoai")]
        public LoaiSanPham LoaiSanPham { get; set; }

        public int MaNCC { get; set; }
        [ForeignKey("MaNCC")]
        public NhaCungCap NhaCungCap { get; set; }
    }
}
