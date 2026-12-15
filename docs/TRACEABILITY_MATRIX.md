# Test cases và truy vết · Web đặt hàng siêu thị

Các mục là tiêu chí kỹ thuật suy ra từ mã và phạm vi kiểm tra. Mã yêu cầu chỉ dùng trong hồ sơ này. Minh chứng tại [Test Report](TEST_REPORT.md).

| ID | Chức năng | Nguồn | Ca | Thao tác | Kỳ vọng | Thực tế | Trạng thái | Lỗi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R5-1 | Build | APIBTL.csproj | T5-1 | dotnet build | Không lỗi | 0 lỗi, 0 cảnh báo | PASS | — |
| R5-2 | JWT | Program.cs | T5-2 | Khởi động không có khóa | Từ chối khởi động | InvalidOperationException | PASS | — |
| R5-3 | Webhook | Controllers/StoreController.cs | T5-3 | POST {} tới hai webhook khi thiếu cấu hình | 401 | Cả hai 401 | PASS | — |
| R5-4 | Mua hàng | Data | T5-4 | E2E SQL Server | Bảo toàn giao dịch | Chưa kết nối SQL Server | BLOCKED | — |
