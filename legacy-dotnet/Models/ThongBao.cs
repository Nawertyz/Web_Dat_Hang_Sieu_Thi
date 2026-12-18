using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("ThongBao")]
    public class ThongBao
    {
        [Key]
        public int MaTB { get; set; }
        public int MaKH { get; set; }
        public int? MaDH { get; set; }
        public string TieuDe { get; set; } = string.Empty;
        public string NoiDung { get; set; } = string.Empty;
        public string Loai { get; set; } = string.Empty;
        public bool DaDoc { get; set; }
        public DateTime NgayTao { get; set; }
    }
}
