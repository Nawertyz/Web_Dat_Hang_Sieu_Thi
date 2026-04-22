namespace APIBTL.Models
{
    public class SepayWebhookRequest
    {
        public string? Content { get; set; }
        public string? Description { get; set; }
        public decimal? TransferAmount { get; set; }
        public decimal? Amount { get; set; }
    }
}