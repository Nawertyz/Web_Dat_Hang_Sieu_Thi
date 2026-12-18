using APIBTL.Data;
using APIBTL.Models;
using Microsoft.AspNetCore.Mvc;

namespace APIBTL.Controllers
{
    [Route("api/donhang")]
    [ApiController]
    public class DonHangController : ControllerBase
    {
        private readonly MyDbContext _context;

        public DonHangController(MyDbContext context)
        {
            _context = context;
        }

        [HttpPost]
        public IActionResult Create(DonHang model)
        {
            model.NgayDat = DateTime.Now;

            decimal tong = 0;

            if (model.ChiTietDonHangs == null || !model.ChiTietDonHangs.Any())
                return BadRequest("Đơn hàng không có sản phẩm");

            foreach (var ct in model.ChiTietDonHangs)
            {
                var sp = _context.SanPhams.Find(ct.MaSP);
                if (sp == null) return BadRequest("Sản phẩm không tồn tại");

                if (sp.SoLuongTon < ct.SoLuong)
                    return BadRequest("Không đủ hàng");

                ct.DonGia = sp.Gia;
                tong += ct.SoLuong * sp.Gia;

                sp.SoLuongTon -= ct.SoLuong;
            }

            if (model.MaKM != null)
            {
                var km = _context.Set<KhuyenMai>().Find(model.MaKM);
                if (km != null)
                    tong = tong * (1 - km.PhanTramGiam / 100.0m);
            }

            model.TongTien = tong;

            _context.DonHangs.Add(model);
            _context.SaveChanges();

            return Ok(model);
        }
    }
}
