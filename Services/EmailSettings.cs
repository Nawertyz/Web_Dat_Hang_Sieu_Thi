namespace APIBTL.Services
{
    public class EmailSettings
    {
        public string FromName { get; set; } = "LYNMart";
        public string FromEmail { get; set; } = "noreply@lynmart.local";
        public string SmtpHost { get; set; } = string.Empty;
        public int SmtpPort { get; set; } = 587;
        public string SmtpUser { get; set; } = string.Empty;
        public string SmtpPass { get; set; } = string.Empty;
        public bool EnableSsl { get; set; } = true;
        public string PickupFolder { get; set; } = "App_Data/email-log";
        public string VietQrBankId { get; set; } = "970422";
        public string VietQrAccountNo { get; set; } = "0123456789";
        public string VietQrAccountName { get; set; } = "LYNMART";
        public string VietQrBankName { get; set; } = "MB Bank";
        public string WebhookSecret { get; set; } = string.Empty;
    }
}
