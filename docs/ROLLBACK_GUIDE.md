# Phục hồi · Web đặt hàng siêu thị

Không chuyển production trong đợt này. Giữ [mốc gốc](https://github.com/Nawertyz/Web_Dat_Hang_Sieu_Thi/commit/b21b1198f8d56851c7c18977aa32c64409480203) để dựng lại bản so sánh ở môi trường biệt lập. Nếu cần rút bản QA, ngừng phát hành và tạo revert theo từng commit trên nhánh riêng. Không ghi đè nhánh gốc hoặc khôi phục secret đã lộ.

Các giá trị đã đưa lên Git phải được rà soát, thay mới nếu đã sử dụng. Lịch sử và nhánh gốc vẫn còn giá trị cũ. Cần chuyển cách lưu mật khẩu có kiểm soát, kiểm tra đăng nhập, quyền, SQL Server và thanh toán trước khi triển khai.

Trước khi đổi hệ thống, lưu cấu hình riêng, bản dữ liệu, tài nguyên và phiên bản ứng dụng. Thử phục hồi ở môi trường cách ly rồi chạy [các ca đối chiếu](TRACEABILITY_MATRIX.md). Nếu có ghi mới sau chuyển đổi, tạm khóa ghi có phê duyệt, xuất chênh lệch, đối chiếu khóa và lịch sử, nhập có kiểm soát rồi xác nhận kết quả trước khi chuyển lưu lượng về. Chưa diễn tập rollback production.
