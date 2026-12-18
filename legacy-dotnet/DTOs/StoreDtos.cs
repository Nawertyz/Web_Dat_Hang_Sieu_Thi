using System.ComponentModel.DataAnnotations;

namespace APIBTL.DTOs
{
    public class ProductDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public decimal Price { get; set; }
        public int Stock { get; set; }
        public bool IsOutOfStock { get; set; }
        public string Img { get; set; } = string.Empty;
        public string Brand { get; set; } = string.Empty;
        public string Unit { get; set; } = "Sản phẩm";
        public string Desc { get; set; } = string.Empty;
        public string ProductInfo { get; set; } = string.Empty;
        public string CategoryId { get; set; } = string.Empty;
        public string CategoryName { get; set; } = string.Empty;
    }

    public class CategoryDto
    {
        public string Id { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public List<string> Brands { get; set; } = new();
    }

    public class RegisterRequest
    {
        [Required(ErrorMessage = "Vui lòng nhập họ tên.")]
        [StringLength(100, MinimumLength = 2, ErrorMessage = "Họ tên phải từ 2 đến 100 ký tự.")]
        public string FullName { get; set; } = string.Empty;

        [Required(ErrorMessage = "Vui lòng nhập số điện thoại.")]
        [RegularExpression(@"^0\d{9}$", ErrorMessage = "Số điện thoại không hợp lệ")]
        public string Phone { get; set; } = string.Empty;

        [EmailAddress(ErrorMessage = "Email không hợp lệ.")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Vui lòng nhập mật khẩu.")]
        [RegularExpression(@"^$|.{6,}$", ErrorMessage = "Mật khẩu tối thiểu 6 ký tự.")]
        public string Password { get; set; } = string.Empty;
    }

    public class LoginRequest
    {
        [Required(ErrorMessage = "Vui lòng nhập tài khoản.")]
        public string Phone { get; set; } = string.Empty;

        [Required(ErrorMessage = "Vui lòng nhập mật khẩu.")]
        [RegularExpression(@"^$|.{6,}$", ErrorMessage = "Mật khẩu tối thiểu 6 ký tự.")]
        public string Password { get; set; } = string.Empty;
    }

    public class UpdateProfileRequest
    {
        [StringLength(100, MinimumLength = 2, ErrorMessage = "Họ tên phải từ 2 đến 100 ký tự.")]
        public string FullName { get; set; } = string.Empty;

        [RegularExpression(@"^$|0\d{9}$", ErrorMessage = "Số điện thoại không hợp lệ")]
        public string Phone { get; set; } = string.Empty;

        [EmailAddress(ErrorMessage = "Email không hợp lệ.")]
        public string Email { get; set; } = string.Empty;

        [RegularExpression(@"^$|.{6,}$", ErrorMessage = "Mật khẩu tối thiểu 6 ký tự.")]
        public string Password { get; set; } = string.Empty;

        public string Address { get; set; } = string.Empty;
    }

    public class ResetPasswordRequest
    {
        [Required(ErrorMessage = "Vui lòng nhập số điện thoại.")]
        [RegularExpression(@"^0\d{9}$", ErrorMessage = "Số điện thoại không hợp lệ")]
        public string Phone { get; set; } = string.Empty;

        [Required(ErrorMessage = "Vui lòng nhập mật khẩu mới.")]
        [RegularExpression(@"^$|.{6,}$", ErrorMessage = "Mật khẩu tối thiểu 6 ký tự.")]
        public string Password { get; set; } = string.Empty;
    }

    public class UserProfileDto
    {
        public int MaKH { get; set; }
        public string FullName { get; set; } = string.Empty;
        public string Phone { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Address { get; set; } = string.Empty;
        public string Role { get; set; } = "KhachHang";
        public string RedirectUrl { get; set; } = "/index.html";
        public bool IsAdmin { get; set; }
        public string Token { get; set; } = string.Empty;
    }

    public class OrderItemRequest
    {
        [Range(1, int.MaxValue, ErrorMessage = "Mã sản phẩm không hợp lệ.")]
        public int ProductId { get; set; }

        [Range(1, 1000, ErrorMessage = "Số lượng phải lớn hơn 0.")]
        public int Qty { get; set; }
    }

    public class CreateOrderRequest
    {
        [Required] public string Phone { get; set; } = string.Empty;
        [Required] public string Receiver { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        [Required] public string City { get; set; } = string.Empty;
        [Required] public string District { get; set; } = string.Empty;
        [Required] public string Ward { get; set; } = string.Empty;
        [Required] public string Address { get; set; } = string.Empty;
        [Required] public string Payment { get; set; } = string.Empty;
        public string DeliveryLabel { get; set; } = string.Empty;
        public string Note { get; set; } = string.Empty;
        public string PromoCode { get; set; } = string.Empty;
        [MinLength(1, ErrorMessage = "Đơn hàng phải có ít nhất 1 sản phẩm.")]
        public List<OrderItemRequest> Items { get; set; } = new();
    }

    public class PromotionValidateRequest
    {
        public string Code { get; set; } = string.Empty;
        public decimal OrderAmount { get; set; }
        public string Phone { get; set; } = string.Empty;
    }

    public class PromotionValidateResponse
    {
        public bool Valid { get; set; }
        public string Code { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
        public decimal DiscountAmount { get; set; }
        public int? PromotionId { get; set; }
        public string Name { get; set; } = string.Empty;
        public int Percent { get; set; }
        public bool AutoApplied { get; set; }
    }

    public class PromotionAvailableDto
    {
        public int PromotionId { get; set; }
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int Percent { get; set; }
        public decimal DiscountAmount { get; set; }
        public decimal MinOrderAmount { get; set; }
        public int RemainingQuantity { get; set; }
        public bool Eligible { get; set; }
        public bool IsBest { get; set; }
        public string Message { get; set; } = string.Empty;
    }

    public class OrderItemDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Img { get; set; } = string.Empty;
        public string Brand { get; set; } = string.Empty;
        public string Unit { get; set; } = string.Empty;
        public decimal Price { get; set; }
        public int Qty { get; set; }
    }

    public class OrderDto
    {
        public int Id { get; set; }
        public string Code { get; set; } = string.Empty;
        public string CreatedAt { get; set; } = string.Empty;
        public string CreatedAtText { get; set; } = string.Empty;
        public string Receiver { get; set; } = string.Empty;
        public string Phone { get; set; } = string.Empty;
        public string Address { get; set; } = string.Empty;
        public string Payment { get; set; } = string.Empty;
        public string DeliveryLabel { get; set; } = string.Empty;
        public string Note { get; set; } = string.Empty;
        public decimal Total { get; set; }
        public decimal Subtotal { get; set; }
        public decimal ShippingFee { get; set; }
        public decimal DiscountAmount { get; set; }
        public string AppliedPromoCode { get; set; } = string.Empty;
        public string QrCodeUrl { get; set; } = string.Empty;
        public string QrTransferContent { get; set; } = string.Empty;
        public string QrBankName { get; set; } = string.Empty;
        public string QrBankAccount { get; set; } = string.Empty;
        public string QrAccountName { get; set; } = string.Empty;
        public string QrExpiresAt { get; set; } = string.Empty;
        public int QrRemainingSeconds { get; set; }
        public bool QrExpired { get; set; }
        public string CancelReason { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public string StatusText { get; set; } = string.Empty;
        public bool CanCancel { get; set; }
        public bool IsPaid { get; set; }
        public List<OrderItemDto> Items { get; set; } = new();
    }

    public class CartItemRequest
    {
        [Range(1, int.MaxValue, ErrorMessage = "Mã sản phẩm không hợp lệ.")]
        public int ProductId { get; set; }

        [Range(1, 1000, ErrorMessage = "Số lượng phải lớn hơn 0.")]
        public int Qty { get; set; }
    }

    public class UpdateCartRequest
    {
        public List<CartItemRequest> Items { get; set; } = new();
    }

    public class CartItemDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Img { get; set; } = string.Empty;
        public string Brand { get; set; } = string.Empty;
        public string Unit { get; set; } = "Sản phẩm";
        public decimal Price { get; set; }
        public int Qty { get; set; }
        public decimal LineTotal { get; set; }
    }

    public class CartDto
    {
        public int CartId { get; set; }
        public int CustomerId { get; set; }
        public string Phone { get; set; } = string.Empty;
        public int TotalQty { get; set; }
        public decimal TotalAmount { get; set; }
        public List<CartItemDto> Items { get; set; } = new();
    }

    public class OrderPaymentQrDto
    {
        public int OrderId { get; set; }
        public string OrderCode { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public string QrCodeUrl { get; set; } = string.Empty;
        public string TransferContent { get; set; } = string.Empty;
        public string BankName { get; set; } = string.Empty;
        public string BankAccount { get; set; } = string.Empty;
        public string AccountName { get; set; } = string.Empty;
        public string ExpiresAt { get; set; } = string.Empty;
        public int RemainingSeconds { get; set; }
        public bool IsExpired { get; set; }
        public string Status { get; set; } = string.Empty;
    }

    public class BankTransferWebhookRequest
    {
        public string Secret { get; set; } = string.Empty;
        public string OrderCode { get; set; } = string.Empty;
        public string TransferContent { get; set; } = string.Empty;
        public decimal Amount { get; set; }
    }
}
