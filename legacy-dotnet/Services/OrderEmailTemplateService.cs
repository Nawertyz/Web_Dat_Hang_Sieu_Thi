using APIBTL.Models;
using Microsoft.AspNetCore.Hosting;
using System.Net;
using System.Text;

namespace APIBTL.Services
{
    public class OrderEmailTemplateService
    {
        private readonly IWebHostEnvironment _env;

        public OrderEmailTemplateService(IWebHostEnvironment env)
        {
            _env = env;
        }

        public string BuildOrderEmailHtml(DonHang order, string title, bool includeQrHint = false)
        {
            var rows = string.Join("", order.ChiTietDonHangs.Select(x => $@"
                <tr>
                    <td style='padding:10px;border-bottom:1px solid #eee'>
                        {BuildEmailImageTag(x.SanPham?.HinhAnh)}
                    </td>
                    <td style='padding:10px;border-bottom:1px solid #eee'>{HtmlEncode(x.SanPham?.TenSP)}</td>
                    <td style='padding:10px;border-bottom:1px solid #eee;text-align:center'>{x.SoLuong}</td>
                    <td style='padding:10px;border-bottom:1px solid #eee;text-align:right'>{x.DonGia:N0}đ</td>
                </tr>"));

            var statusColor = GetStatusColor(order.TrangThai);
            var statusText = HtmlEncode(order.TrangThai);
            var deliveryLabel = ExtractDeliveryLabel(order.DiaChiGiaoHang?.GhiChu);
            var noteText = ExtractPlainNote(order.DiaChiGiaoHang?.GhiChu);

            var cancelInfo = string.IsNullOrWhiteSpace(order.LyDoHuy)
                ? string.Empty
                : $@"<div style='margin-top:12px;padding:12px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca'>
                        <strong>Lý do hủy:</strong> {HtmlEncode(order.LyDoHuy)}
                    </div>";

            var deliveryInfo = string.IsNullOrWhiteSpace(deliveryLabel)
                ? string.Empty
                : $@"<div><strong>Khung giờ giao:</strong> {HtmlEncode(deliveryLabel)}</div>";

            var noteInfo = string.IsNullOrWhiteSpace(noteText)
                ? string.Empty
                : $@"<div><strong>Ghi chú:</strong> {HtmlEncode(noteText)}</div>";

            var promo = !string.IsNullOrWhiteSpace(order.KhuyenMai?.MaCode)
                ? $@"<div style='margin-top:12px;padding:12px;border-radius:10px;background:#eff6ff;border:1px solid #bfdbfe'>
                        <strong>Mã giảm giá:</strong> {HtmlEncode(order.KhuyenMai.MaCode)}
                    </div>"
                : string.Empty;

            var qrInfo = includeQrHint && string.Equals(order.LoaiThanhToan, "QR", StringComparison.OrdinalIgnoreCase)
                ? $@"<div style='margin-top:12px;padding:12px;border-radius:10px;background:#fff7ed;border:1px solid #fed7aa'>
                        <div><strong>Đơn hàng đang chờ thanh toán QR</strong></div>
                        <div>Số tiền: <strong>{order.TongTien:N0}đ</strong></div>
                        <div>Nội dung chuyển khoản: <strong>LYN{order.MaDH:000000}</strong></div>
                        <div>Hạn thanh toán: <strong>{(order.HanThanhToan.HasValue ? order.HanThanhToan.Value.ToString("dd/MM/yyyy HH:mm:ss") : "--")}</strong></div>
                    </div>"
                : string.Empty;

            var previewText = $"LYN Mart {title}. Mã đơn hàng LYN{order.MaDH:000000}. Trạng thái {order.TrangThai}.";

            return $@"<!DOCTYPE html>
<html lang='vi'>
<head>
  <meta charset='utf-8'>
  <meta name='viewport' content='width=device-width, initial-scale=1.0'>
  <title>{HtmlEncode(title)}</title>
</head>
<body style='margin:0;padding:0;font-family:Arial,sans-serif;background:#f8fafc;'>
<div style='display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all;'>
  {HtmlEncode(previewText)}
</div>
<div style='font-family:Arial,sans-serif;background:#f8fafc;padding:24px'>
  <div style='max-width:700px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb'>
    <div style='background:#e30613;color:#fff;padding:18px 24px;font-size:24px;font-weight:700;font-style:italic'>LYN Mart</div>
    <div style='padding:24px'>
      <h2 style='margin:0 0 10px'>{HtmlEncode(title)}</h2>
      <p>Xin chào {HtmlEncode(order.KhachHang?.TenKH)},</p>

      <div style='display:grid;gap:10px;background:#f9fafb;padding:16px;border-radius:12px;border:1px solid #e5e7eb'>
        <div><strong>Mã đơn hàng:</strong> LYN{order.MaDH:000000}</div>
        <div>
          <strong>Trạng thái:</strong>
          <span style='display:inline-block;background:{statusColor};color:#fff;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700'>
            {statusText}
          </span>
        </div>
        <div><strong>Hình thức thanh toán:</strong> {HtmlEncode(order.LoaiThanhToan)}</div>
        {deliveryInfo}
        <div><strong>Địa chỉ giao:</strong> {HtmlEncode(order.DiaChiGiaoHang?.DiaChi)}</div>
        {noteInfo}
      </div>

      {cancelInfo}
      {promo}
      {qrInfo}

      <table style='width:100%;border-collapse:collapse;margin-top:16px'>
        <thead>
          <tr>
            <th style='text-align:left;padding:10px;border-bottom:2px solid #eee'>Ảnh</th>
            <th style='text-align:left;padding:10px;border-bottom:2px solid #eee'>Sản phẩm</th>
            <th style='text-align:center;padding:10px;border-bottom:2px solid #eee'>SL</th>
            <th style='text-align:right;padding:10px;border-bottom:2px solid #eee'>Đơn giá</th>
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>

      <div style='margin-top:16px;font-size:18px;font-weight:700;color:#e30613'>Tổng tiền: {order.TongTien:N0}đ</div>
    </div>
  </div>
</div>
</body>
</html>";
        }

        public string BuildPlainTextBody(DonHang order, string title, bool includeQrHint = false)
        {
            var sb = new StringBuilder();
            sb.AppendLine($"LYN Mart - {title}");
            sb.AppendLine($"Mã đơn hàng: LYN{order.MaDH:000000}");
            sb.AppendLine($"Trạng thái: {order.TrangThai}");
            sb.AppendLine($"Hình thức thanh toán: {order.LoaiThanhToan}");

            var deliveryLabel = ExtractDeliveryLabel(order.DiaChiGiaoHang?.GhiChu);
            if (!string.IsNullOrWhiteSpace(deliveryLabel))
                sb.AppendLine($"Khung giờ giao: {deliveryLabel}");

            if (!string.IsNullOrWhiteSpace(order.DiaChiGiaoHang?.DiaChi))
                sb.AppendLine($"Địa chỉ giao: {order.DiaChiGiaoHang.DiaChi}");

            var note = ExtractPlainNote(order.DiaChiGiaoHang?.GhiChu);
            if (!string.IsNullOrWhiteSpace(note))
                sb.AppendLine($"Ghi chú: {note}");

            if (!string.IsNullOrWhiteSpace(order.KhuyenMai?.MaCode))
                sb.AppendLine($"Mã giảm giá: {order.KhuyenMai.MaCode}");

            if (includeQrHint && string.Equals(order.LoaiThanhToan, "QR", StringComparison.OrdinalIgnoreCase))
            {
                sb.AppendLine($"Số tiền QR: {order.TongTien:N0}đ");
                sb.AppendLine($"Nội dung chuyển khoản: LYN{order.MaDH:000000}");
                sb.AppendLine($"Hạn thanh toán: {(order.HanThanhToan.HasValue ? order.HanThanhToan.Value.ToString("dd/MM/yyyy HH:mm:ss") : "--")}");
            }

            sb.AppendLine();
            sb.AppendLine("Sản phẩm:");
            foreach (var item in order.ChiTietDonHangs)
                sb.AppendLine($"- {item.SanPham?.TenSP}: {item.SoLuong} x {item.DonGia:N0}đ");
            sb.AppendLine($"Tổng tiền: {order.TongTien:N0}đ");
            return sb.ToString();
        }

        private static string GetStatusColor(string? status) => status switch
        {
            "Chờ thanh toán QR" => "#d97706",
            "Chờ xác nhận" => "#2563eb",
            "Đã xác nhận" => "#0891b2",
            "Đang chuẩn bị" => "#7c3aed",
            "Đang giao" => "#7c3aed",
            "Đã giao" => "#16a34a",
            "Đã hủy" => "#dc2626",
            _ => "#374151"
        };

        private string BuildEmailImageTag(string? image)
        {
            var imagePath = ResolveImageFilePath(image);
            if (!string.IsNullOrWhiteSpace(imagePath))
            {
                var fileName = Path.GetFileName(imagePath);
                return $"<img src='/images/{HtmlEncode(fileName)}' data-inline-path='{HtmlEncode(imagePath)}' alt='{HtmlEncode(fileName)}' style='width:54px;height:54px;object-fit:contain;border-radius:8px;border:1px solid #eee;background:#fff'>";
            }

            return $"<img src='{GetFallbackSvgDataUri()}' alt='Sản phẩm' style='width:54px;height:54px;object-fit:contain;border-radius:8px;border:1px solid #eee;background:#fff'>";
        }

        private string? ResolveImageFilePath(string? image)
        {
            var webRoot = _env.WebRootPath ?? string.Empty;
            if (string.IsNullOrWhiteSpace(webRoot) || string.IsNullOrWhiteSpace(image))
                return null;

            var normalized = image.Trim().TrimStart('/', '\\').Replace('\\', '/'); if (normalized.StartsWith("images/", StringComparison.OrdinalIgnoreCase))
                normalized = normalized[7..];

            var candidatePaths = new[]
            {
                Path.Combine(webRoot, normalized.Replace('/', Path.DirectorySeparatorChar)),
                Path.Combine(webRoot, "images", normalized.Replace('/', Path.DirectorySeparatorChar))
            }.Distinct();

            return candidatePaths.FirstOrDefault(File.Exists);
        }

        private static string GetFallbackSvgDataUri()
        {
            const string svg = "<svg xmlns='http://www.w3.org/2000/svg' width='54' height='54'><rect width='54' height='54' rx='10' fill='%23f3f4f6'/><text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' font-family='Arial' font-size='14' fill='%239ca3af'>SP</text></svg>";
            return $"data:image/svg+xml;utf8,{svg}";
        }

        private static string HtmlEncode(string? value)
        {
            if (string.IsNullOrEmpty(value)) return string.Empty;
            return value
                .Replace("&", "&amp;")
                .Replace("<", "&lt;")
                .Replace(">", "&gt;")
                .Replace("\"", "&quot;")
                .Replace("'", "&#39;");
        }

        public static string ExtractDeliveryLabel(string? note)
        {
            if (string.IsNullOrWhiteSpace(note)) return string.Empty;
            const string prefix = "[DELIVERY]";
            var start = note.IndexOf(prefix, StringComparison.OrdinalIgnoreCase);
            if (start < 0) return string.Empty;
            start += prefix.Length;
            var end = note.IndexOf("[/DELIVERY]", start, StringComparison.OrdinalIgnoreCase);
            var value = end >= 0 ? note[start..end] : note[start..];
            return value.Trim();
        }

        public static string ExtractPlainNote(string? note)
        {
            if (string.IsNullOrWhiteSpace(note)) return string.Empty;
            var result = note;
            var delivery = ExtractDeliveryLabel(result);
            if (!string.IsNullOrWhiteSpace(delivery))
            {
                result = result.Replace($"[DELIVERY]{delivery}[/DELIVERY]", string.Empty, StringComparison.OrdinalIgnoreCase).Trim();
            }
            return result.Trim().Trim('|').Trim();
        }
    }
}
