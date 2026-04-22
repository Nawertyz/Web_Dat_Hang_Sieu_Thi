using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace APIBTL.Models
{
    [Table("GioHang")]
    public class GioHang
    {
        [Key]
        public int MaGH { get; set; }

        public int MaKH { get; set; }
        [ForeignKey("MaKH")]
        public KhachHang KhachHang { get; set; }
    }
}
