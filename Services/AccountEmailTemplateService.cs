using System.Net;

namespace APIBTL.Services
{
    public class AccountEmailTemplateService
    {
        private const string StoreName = "LYN Mart";
        private const string HeaderRed = "#e30613";
        private const string LockStatusColor = "#b91c1c";
        private const string UnlockStatusColor = "#15803d";

        public string BuildAccountLockedEmail(string userName, string reason, System.DateTime lockedAt)
        {
            var title = "Tài khoản của bạn đã bị khóa";
            var intro = $"Tài khoản của bạn tại <strong>{Html(StoreName)}</strong> hiện đã bị khóa.";
            var detailRows = $@"
                <tr>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;background:#f8fafc;width:190px'><strong>Tên người dùng</strong></td>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb'>{Html(userName)}</td>
                </tr>
                <tr>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;background:#f8fafc'><strong>Trạng thái tài khoản</strong></td>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;color:{LockStatusColor};font-weight:700'>Đã bị khóa</td>
                </tr>
                <tr>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;background:#f8fafc'><strong>Lý do khóa</strong></td>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;color:{LockStatusColor}'>{Html(reason)}</td>
                </tr>
                <tr>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;background:#f8fafc'><strong>Ngày khóa</strong></td>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb'>{lockedAt:dd/MM/yyyy HH:mm:ss}</td>
                </tr>";

            return BuildShell(
                title,
                HeaderRed,
                "Tài khoản của bạn đã bị khóa",
                userName,
                intro,
                detailRows
            );
        }

        public string BuildAccountUnlockedEmail(string userName, System.DateTime unlockedAt)
        {
            var title = "Tài khoản của bạn đã được mở khóa";
            var intro = $"Tài khoản của bạn tại <strong>{Html(StoreName)}</strong> đã được mở khóa và có thể sử dụng lại.";
            var detailRows = $@"
                <tr>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;background:#f8fafc;width:190px'><strong>Tên người dùng</strong></td>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb'>{Html(userName)}</td>
                </tr>
                <tr>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;background:#f8fafc'><strong>Trạng thái tài khoản</strong></td>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;color:{UnlockStatusColor};font-weight:700'>Đã được mở khóa</td>
                </tr>
                <tr>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb;background:#f8fafc'><strong>Ngày mở khóa</strong></td>
                    <td style='padding:12px 14px;border:1px solid #e5e7eb'>{unlockedAt:dd/MM/yyyy HH:mm:ss}</td>
                </tr>";

            return BuildShell(
                title,
                HeaderRed,
                "Tài khoản của bạn đã được mở khóa",
                userName,
                intro,
                detailRows
            );
        }

        private static string BuildShell(
            string title,
            string headerColor,
            string heading,
            string userName,
            string intro,
            string detailRows)
        {
            return $@"<!DOCTYPE html>
<html lang='vi'>
<head>
  <meta charset='utf-8'>
  <meta name='viewport' content='width=device-width, initial-scale=1.0'>
  <title>{Html(title)}</title>
</head>
<body style='margin:0;padding:0;font-family:Arial,sans-serif;background:#f3f4f6;'>
<div style='background:#f3f4f6;padding:32px 16px;'>
  <div style='max-width:720px;margin:0 auto;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #e5e7eb;box-shadow:0 10px 30px rgba(0,0,0,0.08);'>
    
    <div style='background:{headerColor};padding:22px 28px;color:#fff;'>
      <div style='font-size:30px;font-weight:800;font-style:italic;letter-spacing:0.3px;'>{Html(StoreName)}</div>
    </div>

    <div style='padding:28px;'>
      <h2 style='margin:0 0 12px;font-size:28px;line-height:1.3;color:{headerColor};font-weight:800;'>
        {Html(heading)}
      </h2>

      <p style='margin:0 0 10px;font-size:16px;color:#111827;line-height:1.7;'>
        Xin chào <strong>{Html(userName)}</strong>,
      </p>

      <p style='margin:0 0 18px;font-size:15px;color:#374151;line-height:1.8;'>
        {intro}
      </p>

      <div style='margin-top:18px;border:1px solid #e5e7eb;border-radius:18px;overflow:hidden;background:#fff;'>
        <table style='width:100%;border-collapse:collapse;font-size:15px;'>
          {detailRows}
        </table>
      </div>

      <div style='margin-top:28px;font-size:15px;color:#475569;line-height:1.8;'>
        Trân trọng,<br>
        <strong style='color:{headerColor};'>{Html(StoreName)}</strong>
      </div>
    </div>

    <div style='padding:16px 24px;background:#f8fafc;color:#64748b;font-size:12px;border-top:1px solid #e5e7eb;text-align:center;'>
      Email được gửi tự động từ hệ thống {Html(StoreName)}.
    </div>
  </div>
</div>
</body>
</html>";
        }

        private static string Html(string value)
        {
            return WebUtility.HtmlEncode(value ?? string.Empty);
        }
    }
}