using Microsoft.Extensions.Options;
using System.Net;
using System.Net.Mail;
using System.Text;
using System.Text.RegularExpressions;

namespace APIBTL.Services
{
    public class EmailService
    {
        private readonly EmailSettings _settings;
        private readonly IWebHostEnvironment _env;

        public EmailService(IOptions<EmailSettings> options, IWebHostEnvironment env)
        {
            _settings = options.Value;
            _env = env;
        }

        public async Task SendAsync(string? toEmail, string subject, string htmlBody)
        {
            if (string.IsNullOrWhiteSpace(toEmail)) return;

            if (!string.IsNullOrWhiteSpace(_settings.SmtpHost) && !string.IsNullOrWhiteSpace(_settings.FromEmail))
            {
                using var client = new SmtpClient(_settings.SmtpHost, _settings.SmtpPort)
                {
                    EnableSsl = _settings.EnableSsl
                };
                if (!string.IsNullOrWhiteSpace(_settings.SmtpUser))
                    client.Credentials = new NetworkCredential(_settings.SmtpUser, _settings.SmtpPass);

                using var mail = new MailMessage
                {
                    From = new MailAddress(_settings.FromEmail, _settings.FromName),
                    Subject = subject,
                    IsBodyHtml = false,
                    BodyEncoding = Encoding.UTF8,
                    SubjectEncoding = Encoding.UTF8
                };
                mail.To.Add(toEmail);

                var htmlForMail = htmlBody;
                var plainTextBody = ExtractPlainText(htmlBody);
                var inlineImages = new List<(string Path, string Cid, string Mime)>();
                foreach (Match match in Regex.Matches(htmlBody, "data-inline-path='([^']+)'", RegexOptions.IgnoreCase))
                {
                    var path = WebUtility.HtmlDecode(match.Groups[1].Value);
                    if (string.IsNullOrWhiteSpace(path) || !File.Exists(path)) continue;

                    var cid = $"orderimg_{inlineImages.Count}_{Guid.NewGuid():N}";
                    var mime = Path.GetExtension(path).ToLowerInvariant() switch
                    {
                        ".png" => "image/png",
                        ".webp" => "image/webp",
                        ".gif" => "image/gif",
                        ".svg" => "image/svg+xml",
                        _ => "image/jpeg"
                    };

                    htmlForMail = Regex.Replace(
                        htmlForMail,
                        $@"src='[^']*'\s+data-inline-path='{Regex.Escape(WebUtility.HtmlEncode(path))}'",
                        $"src='cid:{cid}'",
                        RegexOptions.IgnoreCase,
                        TimeSpan.FromSeconds(1));
                    htmlForMail = htmlForMail.Replace($" data-inline-path='{WebUtility.HtmlEncode(path)}'", string.Empty);
                    inlineImages.Add((path, cid, mime));
                }

                mail.Body = plainTextBody;
                var plainTextView = AlternateView.CreateAlternateViewFromString(plainTextBody, Encoding.UTF8, "text/plain");
                mail.AlternateViews.Add(plainTextView);

                var alternateView = AlternateView.CreateAlternateViewFromString(htmlForMail, Encoding.UTF8, "text/html");
                foreach (var item in inlineImages)
                {
                    alternateView.LinkedResources.Add(new LinkedResource(item.Path, item.Mime)
                    {
                        ContentId = item.Cid,
                        TransferEncoding = System.Net.Mime.TransferEncoding.Base64
                    });
                }
                mail.AlternateViews.Add(alternateView);
                await client.SendMailAsync(mail);
                return;
            }

            var folder = Path.Combine(_env.ContentRootPath, _settings.PickupFolder.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(folder);
            var safe = string.Concat(subject.Where(ch => !Path.GetInvalidFileNameChars().Contains(ch)));
            var file = Path.Combine(folder, $"{DateTime.Now:yyyyMMdd_HHmmss_fff}_{safe}.html");
            await File.WriteAllTextAsync(file, $"<h3>TO: {WebUtility.HtmlEncode(toEmail)}</h3><h4>{WebUtility.HtmlEncode(subject)}</h4>{htmlBody}");
        }

        private static string ExtractPlainText(string html)
        {
            if (string.IsNullOrWhiteSpace(html)) return string.Empty;
            var withoutPreview = Regex.Replace(html, "<style.*?</style>", string.Empty, RegexOptions.IgnoreCase | RegexOptions.Singleline);
            withoutPreview = Regex.Replace(withoutPreview, "<script.*?</script>", string.Empty, RegexOptions.IgnoreCase | RegexOptions.Singleline);
            withoutPreview = Regex.Replace(withoutPreview, "<[^>]+>", " ", RegexOptions.Singleline);
            withoutPreview = WebUtility.HtmlDecode(withoutPreview);
            withoutPreview = Regex.Replace(withoutPreview, @"\s+", " ").Trim();
            return withoutPreview;
        }

    }
}
