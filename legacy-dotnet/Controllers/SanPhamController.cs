using APIBTL.Data;
using APIBTL.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace APIBTL.Controllers
{
    [Route("api/sanpham")]
    [ApiController]
    public class SanPhamController : ControllerBase
    {
        private readonly MyDbContext _context;

        public SanPhamController(MyDbContext context)
        {
            _context = context;
        }

        [HttpGet]
        public IActionResult GetAll()
        {
            return Ok(_context.SanPhams.ToList());
        }

        [HttpGet("{id}")]
        public IActionResult Get(int id)
        {
            var sp = _context.SanPhams.Find(id);
            if (sp == null) return NotFound();
            return Ok(sp);
        }

        [HttpGet("search")]
        public IActionResult Search(string name)
        {
            return Ok(_context.SanPhams
                .Where(x => name == null || x.TenSP.Contains(name))
                .ToList());
        }

        [HttpGet("paging")]
        public IActionResult Paging(int page = 1)
        {
            int size = 5;
            var data = _context.SanPhams
                .Skip((page - 1) * size)
                .Take(size)
                .ToList();

            return Ok(data);
        }

        [Authorize(Roles = "Admin")]
        [HttpPost]
        public IActionResult Create(SanPham sp)
        {
            _context.SanPhams.Add(sp);
            _context.SaveChanges();
            return Ok(sp);
        }

        [Authorize(Roles = "Admin")]
        [HttpPut("{id}")]
        public IActionResult Update(int id, SanPham sp)
        {
            var old = _context.SanPhams.Find(id);
            if (old == null) return NotFound();

            old.TenSP = sp.TenSP;
            old.Gia = sp.Gia;
            old.SoLuongTon = sp.SoLuongTon;

            _context.SaveChanges();
            return Ok(old);
        }

        [Authorize(Roles = "Admin")]
        [HttpDelete("{id}")]
        public IActionResult Delete(int id)
        {
            var sp = _context.SanPhams.Find(id);
            if (sp == null) return NotFound();

            _context.SanPhams.Remove(sp);
            _context.SaveChanges();
            return Ok();
        }
    }
}
