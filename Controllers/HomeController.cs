using System.Diagnostics;
using APIBTL.Models;
using Microsoft.AspNetCore.Mvc;

namespace APIBTL.Controllers
{
    public class HomeController : Controller
    {
        private readonly ILogger<HomeController> _logger;

        public HomeController(ILogger<HomeController> logger)
        {
            _logger = logger;
        }

        public IActionResult Index()
        {
            return Redirect("/index.html");
        }

        public IActionResult Privacy()
        {
            return Redirect("/index.html");
        }

        [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
        public IActionResult Error()
        {
            return Redirect("/index.html");
        }
    }
}
