# Kế hoạch sửa lỗi TSG Tutor (26/12/2026)

> File này mô tả lỗ hổng bảo mật chưa vá. Đừng push lên GitHub trước khi xong Prompt 1 và 2.

Mức độ kiểm chứng của từng lỗi:

- **[CHẠY]**: đã tái hiện bằng test hoặc bằng trình duyệt.
- **[ĐỌC]**: chỉ đọc code, chưa chạy thử. Prompt yêu cầu xác nhận trước khi sửa.

## Tiến độ (26/12/2026)

**Đã sửa:** A1, A2 (phần code), A4, B1, B2, B3, B4, B5, B6, B8, B11, B13, C1, C2, C3, C4, C5, C10.

**Chưa sửa:** các mã còn lại. Nên làm tiếp A3, A5, A6, A7, B7, B9, B10. Khi dùng các prompt ở mục 4, bỏ qua những mã đã sửa.

**A2 chưa xong hẳn:** khóa cũ vẫn nằm trong lịch sử git, phải đổi khóa mới ở PayOS, JWT và SMTP.

### Kiểm tra dữ liệu cũ

Code mới không tự sửa dữ liệu đã sai từ trước. Ba câu lệnh dưới đây chỉ đọc, dùng để tìm các dòng cần xử lý (SQL Server).

```sql
-- Gia sư đang "Verified" nhưng chưa có CCCD được duyệt
SELECT t.TutorId, t.IsPublished
FROM TutorProfiles t
WHERE t.VerificationStatus = 'Verified'
  AND NOT EXISTS (SELECT 1 FROM IdentityDocuments d WHERE d.TutorId = t.TutorId AND d.Status = 'Approved');

-- Buổi đã nghỉ, hủy hoặc bị từ chối, đã trả tiền nhưng chưa có khoản hoàn
SELECT b.BookingId, b.Status, p.PaymentId, p.PayerUserId, p.Amount, p.PaidAt
FROM Bookings b
JOIN Payments p ON p.BookingId = b.BookingId AND p.Status = 'Success'
WHERE b.Status IN ('Excused', 'Cancelled', 'Rejected')
  AND NOT EXISTS (SELECT 1 FROM Refunds r WHERE r.PaymentId = p.PaymentId);

-- Ca SOS cũ ghi "Paid" nhưng không có ngày chuyển tiền: giờ gia sư rút được qua ví
SELECT SessionId, TutorId, BookingId
FROM SosSessions
WHERE PayoutStatus = 'Paid' AND TutorPaidAt IS NULL;
```

## 1. Danh sách lỗi

### Bảo mật và tiền (sửa trước)

| # | Lỗi | Hậu quả | Kiểm chứng |
|---|---|---|---|
| A1 | `POST /api/payments/booking/{id}/simulate-success` mở cho mọi tài khoản đăng nhập, không chặn ở production | Học viên hoặc gia sư của đơn tự đánh dấu "đã thanh toán" mà không trả tiền | [CHẠY] ở tầng service |
| A2 | Khóa PayOS, JWT và mật khẩu SMTP nằm trong `appsettings*.json` được git theo dõi | Ai đọc được repo có thể giả token đăng nhập, dùng tài khoản PayOS/email | [ĐỌC] |
| A3 | `POST /api/payments/confirm-webhook` cho phép ẩn danh | Người lạ có thể đổi địa chỉ webhook PayOS | [ĐỌC] |
| A4 | API công khai chi tiết gia sư trả email, số điện thoại, địa chỉ nhà. API tìm kiếm trả email, số điện thoại | Lộ dữ liệu cá nhân, học viên giao dịch ngoài hệ thống | [CHẠY] với API chi tiết, [ĐỌC] với tìm kiếm |
| A5 | `GET /api/ai/diagnoses/{id}` không kiểm tra chủ sở hữu; `AppHub.JoinGroupChat` không kiểm tra thành viên | Xem bài chẩn đoán của người khác, nghe lén chat nhóm | [ĐỌC] |
| A6 | Khóa tài khoản chỉ chặn lúc đăng nhập | Token cũ vẫn dùng được tối đa 7 ngày | [ĐỌC] |
| A7 | OTP dùng `new Random()`, không giới hạn số lần thử, in ra console khi gửi mail lỗi | Có thể dò mã | [ĐỌC] |
| B1 | Buổi được duyệt nghỉ (`Excused`) không hoàn tiền | Tiền kẹt trong ký quỹ | [CHẠY] |
| B2 | Học viên xin nghỉ thì cả gia sư lẫn học viên đều bị 403 khi duyệt | Đơn xin nghỉ không bao giờ được xử lý | [CHẠY] |
| B3 | Thu nhập SOS bị ghi `PayoutStatus = "Paid"` ngay khi gia sư nhận ca | Gia sư không bao giờ nhận được tiền SOS vào ví | [CHẠY] ở ví, [ĐỌC] ở lúc nhận ca |
| B4 | Gia sư đã rút tiền qua ví, admin vẫn "Xác nhận chi trả" được cho cùng buổi | Trả tiền hai lần | [CHẠY] |
| B5 | Admin chi trả được cho buổi chưa diễn ra, buổi bị ép thành `Completed` | Trả tiền cho buổi chưa dạy | [CHẠY] |
| B6 | Thanh toán về sau khi đơn đã hủy: ghi nhận tiền nhưng đơn vẫn hủy, không hoàn | Học viên mất tiền | [CHẠY] qua đoạn code dùng chung với webhook |
| B7 | Hủy được buổi đã học xong: học viên được hoàn 20%, gia sư nhận 0đ | Gia sư mất công, 80% còn lại không thuộc về ai trong ví gia sư | [CHẠY] |
| B8 | Hạn thanh toán 12 giờ áp cho cả các buổi ở tháng sau | Gói nhiều tháng trả từng tháng tự bị hủy các tháng sau | [CHẠY] |
| B9 | Đơn `AwaitingTutor` không bao giờ hết hạn, kể cả khi ngày học đã qua | Giữ chỗ vô thời hạn | [CHẠY] |
| B10 | Hoàn thành buổi học cần cả hai bên xác nhận, không có hạn tự động | Học viên im lặng thì tiền gia sư bị treo | [ĐỌC] |
| B11 | Gia sư công bố hồ sơ là thành "Verified" dù chưa có CCCD được duyệt | Trái với cam kết "100% gia sư xác thực CCCD" | [CHẠY] |
| B12 | Đặt lịch không kiểm tra gia sư còn công bố hồ sơ; xóa được ca đang có yêu cầu `AwaitingTutor` | Đơn mồ côi | [ĐỌC] |
| B13 | Doanh thu SOS bị cộng hai lần trong thống kê admin | Sai số liệu | [ĐỌC] |
| B14 | Trộn `DateTime.Now` và UTC | Lệch 7 giờ trên server Azure khi tính hạn hủy, nhắc lịch | [ĐỌC] |

### Luồng và giao diện

Đo bằng Chrome trên bản build hiện tại, API giả lập, 30 trang × 2 kích thước (375px và 1366px). Bản 1366px không trang nào tràn ngang, không trang nào báo lỗi JavaScript.

| # | Lỗi | Kiểm chứng |
|---|---|---|
| C1 | Điện thoại, tài khoản học viên: **mọi trang tràn ngang 48px, nút menu nằm ngoài màn hình**. Header có quá nhiều biểu tượng | [CHẠY] |
| C2 | Điện thoại, chưa đăng nhập: thanh trên cùng không có nút "Đăng nhập", menu cũng không có | [CHẠY] và [ĐỌC] |
| C3 | `/tutors` tràn ngang 58px ở 375px khi tên trường dài | [CHẠY] |
| C4 | `/payment/result?...&status=success` luôn báo "Thanh toán thành công", kèm biên lai "Đã thanh toán", dù đơn chưa trả tiền | [CHẠY] |
| C5 | Trang thanh toán đếm ngược 15 phút, dọa "giải phóng lịch", trong khi hạn thật là 12 giờ. Tải lại trang là đếm lại | [CHẠY] và [ĐỌC] |
| C6 | Trang thanh toán: buổi online hiện "Học trực tiếp"; ghi hoàn 0% dưới 12 giờ trong khi hệ thống hoàn 20%; "Hoàn 100% nếu bị hủy lịch" gây hiểu nhầm; bước 3 ghi "Gia sư duyệt" dù duyệt xong mới được trả tiền | [ĐỌC], hai ý cuối thấy trên ảnh |
| C7 | Quên mật khẩu và xác thực email hiển thị tiếng Anh; nút Google ở trang đăng nhập cũng tiếng Anh | [CHẠY] |
| C8 | Hiện dữ liệu thô: `2026-12-29`, `Online-PRIVATE`, `Student` | [CHẠY] |
| C9 | Lịch học trên điện thoại: học phí bị cắt thành "750...." | [CHẠY] |
| C10 | Hồ sơ gia sư trên điện thoại: hàng sao, đánh giá, nhắn tin, báo cáo bị vỡ, nút báo cáo tràn khỏi khung | [CHẠY] |
| C11 | "Tháng" không thống nhất: giỏ hàng tính 26/12–25/01, lịch học tính 23/12–22/01, dashboard tính theo tháng dương lịch | [CHẠY] |
| C12 | Token hết hạn: web vẫn coi là đã đăng nhập; code gọi `/Auth/refresh` nhưng backend không có | [ĐỌC] |
| C13 | Bị đẩy sang đăng nhập rồi không quay lại trang cũ (khoảng 15 chỗ gọi thẳng `/login`) | [ĐỌC] |
| C14 | Giỏ hàng không cập nhật sau đăng nhập/đăng xuất | [ĐỌC] |
| C15 | API lỗi tạm thời thì gia sư đã xác thực bị đẩy về trang CCCD/bài test | [ĐỌC] |
| C16 | Đặt nhiều buổi gửi từng request; lỗi giữa chừng để lại một phần đơn | [ĐỌC] |
| C17 | Lịch học ẩn buổi đã hủy/từ chối, học viên không xem lại được lý do và tiền hoàn ở đó | [ĐỌC] |
| C18 | Nhóm học: giao diện chỉ cho gia sư tạo nhóm, nhưng backend và trang chào thầu viết cho học viên tạo. `/study-groups/bids` chỉ chuyển hướng | [CHẠY] và [ĐỌC] |
| C19 | Thông báo rút tiền bấm vào không đi đâu; thông báo trả lời đánh giá đưa học viên sang trang gia sư | [ĐỌC] |
| C20 | Hộp xác nhận không đóng được bằng Escape, cùng lớp với thanh menu; thanh SOS nhấp nháy 0,7 giây/lần; nhiều chữ dưới 11px | [ĐỌC], cỡ chữ [CHẠY] |
| C21 | Trang đăng nhập ghi "Hơn 50.000+ buổi học mỗi tuần", là số viết cứng | [CHẠY] |

### Chất lượng dự án

- 48/48 test hiện có đều đạt, nhưng không test nào phát hiện các lỗi trên. CI chỉ chạy một phần các lớp test.
- `HUONG_DAN_CHAY_DU_AN.md` yêu cầu chạy file SQL đã bị xóa ở commit `d6aeae6`, và không có EF Migrations. Người mới clone về không dựng được database theo hướng dẫn.
- `tutor-platform-client/` là bản frontend cũ còn được git theo dõi.

## 2. Các quy tắc nghiệp vụ cần chốt

Prompt dùng sẵn cột "Mặc định". Nếu muốn khác, sửa bảng này trước khi chạy Prompt 3 và 4.

| # | Câu hỏi | Mặc định |
|---|---|---|
| Q1 | Buổi được duyệt nghỉ xử lý tiền thế nào? | Hoàn 100% cho học viên |
| Q2 | Học viên hủy muộn, phần không hoàn chia cho ai? | 80% gia sư, 20% nền tảng |
| Q3 | Trả tiền gia sư qua đâu? | Chỉ qua ví và yêu cầu rút tiền, bỏ nút chi trả từng buổi |
| Q4 | Khi nào tự hoàn thành buổi học? | 48 giờ sau giờ kết thúc, nếu gia sư đã xác nhận và không có khiếu nại |
| Q5 | Hạn thanh toán của tháng sau trong gói nhiều tháng? | 3 ngày trước buổi đầu của tháng đó |
| Q6 | Gia sư phải trả lời yêu cầu 1-1 trong bao lâu? | 24 giờ, và không muộn hơn 13 giờ trước giờ học |
| Q7 | Ai được tạo nhóm học? | Giữ như giao diện hiện tại: chỉ gia sư |

## 3. Thứ tự làm

| Bước | Prompt | Vì sao |
|---|---|---|
| 1 | Prompt 1: khóa bí mật và endpoint nguy hiểm | Có thể bị khai thác ngay |
| 2 | Prompt 2: quyền truy cập và tài khoản | Lộ dữ liệu cá nhân |
| 3 | Prompt 3: dòng tiền | Sai tiền thật |
| 4 | Prompt 4: vòng đời đặt lịch | Phụ thuộc quy tắc tiền ở bước 3 |
| 5 | Prompt 5: lỗi hiển thị trên điện thoại | Độc lập, có thể làm sớm nếu cần demo |
| 6 | Prompt 6: thanh toán và phiên đăng nhập phía web | Cần API từ bước 3, 4 |
| 7 | Prompt 7: ngôn ngữ và tính nhất quán | |
| 8 | Prompt 8: dọn dẹp, tài liệu, CI | Làm cuối |

Mỗi prompt chạy trong **một phiên mới**, trên một nhánh riêng. Xong thì xem lại thay đổi rồi mới sang prompt kế tiếp.

### Việc bạn phải tự làm

Đổi khóa mới ở bên cung cấp: PayOS (ApiKey, ChecksumKey), mật khẩu ứng dụng email, khóa JWT. Kiểm tra cả khóa Gemini trong `appsettings.json`. Xóa khóa khỏi file là chưa đủ, vì chúng vẫn còn trong lịch sử git. Sau đó đặt khóa mới trong cấu hình của Azure. Đổi khóa JWT sẽ khiến mọi người dùng phải đăng nhập lại.

## 4. Các prompt

### Prompt 1: Khóa bí mật và endpoint nguy hiểm

```text
Dự án: backend ASP.NET Core 8 ở TutorPlatform/, frontend React ở src/, test xUnit ở TutorPlatform.Tests/. Đọc KE_HOACH_SUA_LOI.md mục A1, A2, A3. Trả lời bằng tiếng Việt.

Việc cần làm:
1. PaymentsController "booking/{bookingId}/simulate-success" và PaymentService.SimulateSuccessAsync: chỉ hoạt động khi môi trường là Development VÀ cấu hình Payment:AllowSimulation = true. Còn lại trả 404. Mặc định là false.
2. PaymentsController "confirm-webhook": đổi từ AllowAnonymous sang chỉ Admin.
3. Checkout.jsx: xóa handleSimulatePayment (không nút nào dùng, và nhánh catch vẫn chuyển sang trang thành công). Xóa hàm API tương ứng trong src/api/payment.js nếu không còn nơi gọi.
4. Bỏ mọi giá trị bí mật khỏi appsettings.json, appsettings.Development.json và appsettings.Production.json: JWT, SMTP, PayOS, Gemini, mật khẩu trong chuỗi kết nối nếu có. Thay bằng chuỗi rỗng, đọc từ user-secrets khi dev và biến môi trường khi deploy. Ứng dụng phải dừng khởi động với thông báo rõ ràng nếu thiếu khóa JWT.
5. Swagger chỉ bật ở Development. Xóa WeatherForecastController và model đi kèm.
6. Ghi vào HUONG_DAN_CHAY_DU_AN.md danh sách tên khóa cần đặt và lệnh dotnet user-secrets mẫu với giá trị giả.

Ràng buộc: không in giá trị bí mật ra màn hình hay log. Không viết lại lịch sử git. Không commit hay push.

Hoàn thành khi: có test cho simulate-success bị chặn ở Production và khi cờ tắt; dotnet test đạt toàn bộ; vite build đạt. Cuối cùng liệt kê những khóa tôi phải tự đổi và tên biến môi trường cần đặt trên Azure.
```

### Prompt 2: Quyền truy cập và tài khoản

```text
Đọc KE_HOACH_SUA_LOI.md mục A4 đến A7 và B11. Backend ở TutorPlatform/, frontend ở src/. Trả lời bằng tiếng Việt. Những mục ghi [ĐỌC] thì xác nhận lại trong code trước khi sửa.

1. TutorSearchService.SearchAsync và GetDetailAsync: không trả email, số điện thoại, địa chỉ trong API công khai. Chỉ trả số điện thoại khi người gọi là chính gia sư đó, admin, hoặc học viên có đơn Confirmed/Completed với gia sư. Cập nhật mapTutor trong src/api/tutorSearch.js và TutorProfile.jsx.
2. AiMatchController.GetDiagnosisById: chỉ chủ sở hữu hoặc admin xem được, người khác nhận 404.
3. AppHub.JoinGroupChat: chỉ cho vào khi GroupChatService.CanAccessAsync trả true.
4. Tài khoản bị khóa phải mất quyền ngay, kể cả token cũ và kết nối SignalR mới. Kiểm tra trạng thái khi xác thực JWT, có cache tối đa 60 giây, và xóa cache khi admin khóa.
5. OTP: dùng RandomNumberGenerator; tối đa 5 lần nhập sai mỗi mã; không ghi mã ra log ngoài Development; gửi mail lỗi thì báo lỗi cho người dùng thay vì báo thành công.
6. Thêm giới hạn tần suất cho đăng nhập, gửi mã, xác thực mã, AI natural-search và compare-tutors.
7. TutorWorkspaceService.UpdateProfileAsync: việc công bố hồ sơ không được tự đặt VerificationStatus = "Verified". Chỉ quy trình duyệt CCCD được đặt giá trị này. Muốn công bố phải có CCCD Approved, đạt bài sư phạm và đạt mọi môn đã đăng ký. Tạo ca dạy cũng áp dụng điều kiện này ở server.

Không tự sửa dữ liệu gia sư hiện có. Viết sẵn một truy vấn SELECT để tôi kiểm tra gia sư đang "Verified" mà không có CCCD Approved.

Hoàn thành khi: mỗi mục 1, 2, 4, 5, 7 có ít nhất một test cho trường hợp bị từ chối và một test cho trường hợp hợp lệ; dotnet test và vite build đạt.
```

### Prompt 3: Dòng tiền

```text
Đọc KE_HOACH_SUA_LOI.md mục B1, B3 đến B7, B13 và bảng quy tắc ở phần 2 (Q1, Q2, Q3). Các file chính: PaymentService.cs, WalletService.cs, SosService.cs, BookingService.cs, AdminController.cs. Trả lời bằng tiếng Việt.

Viết test thể hiện hành vi đúng trước, thấy test thất bại, rồi mới sửa.

1. Buổi Excused đã thanh toán: tạo Refund 100% (Q1), không còn nằm trong ký quỹ, giải phóng ca không lặp lại.
2. SosService.ClaimAsync: tạo SosSession với trạng thái chưa trả ("Pending"), không phải "Paid". Khi phiên kết thúc, 80% vào ví khả dụng. Rà mọi nơi đọc PayoutStatus (WalletService, AdminController, GetMetrics) để không cộng SOS hai lần, vì phiên SOS còn tạo cả Booking và Payment.
3. Một buổi chỉ được trả tiền một lần (Q3). Bỏ luồng chi trả từng buổi, kể cả SOS, ở AdminController và AdminDashboard.jsx. Giữ lại phần hiển thị lịch sử đã trả trước đây. Ví vẫn trừ đúng các khoản đã trả theo cách cũ.
4. Webhook PayOS:
   - So số tiền nhận với tổng cần trả; lệch thì không xác nhận đơn và ghi lại để admin xử lý.
   - Tiền về cho đơn đã Cancelled/Expired, kể cả SOS: tạo Refund 100%, báo cho học viên và admin.
   - Nhận cùng một webhook nhiều lần chỉ xử lý một lần.
   - Khi tạo link mới, hủy link cũ ở PayOS, không chỉ ở database.
5. Hủy buổi: không cho hủy khi buổi đã bắt đầu. Khi hoàn một phần, chia phần còn lại theo Q2, hiện trong ví gia sư và doanh thu admin.
6. Refund tạo ra ở trạng thái "Pending", chỉ thành "Processed" khi admin xác nhận đã chuyển. Thông báo cho học viên ghi "đang chờ hoàn tiền" cho tới lúc đó.
7. Mã giảm giá đang viết cứng: kiểm tra ở server rằng mỗi học viên dùng mỗi mã một lần, và mã cho người mới chỉ áp dụng cho đơn đầu tiên.

Trước khi sửa, trình bày ngắn cách bạn xử lý dữ liệu cũ (SOS đã ghi "Paid" nhưng chưa chuyển, Refund đã ghi "Processed" nhưng chưa chuyển). Không tự chạy lệnh cập nhật trên database của tôi, chỉ viết sẵn script.

Hoàn thành khi: có test cho từng mục, và một test tổng kiểm tra tiền học viên trả = tiền hoàn + phần gia sư + phần nền tảng cho các trường hợp hoàn thành, nghỉ, hủy sớm, hủy muộn, SOS. dotnet test và vite build đạt.
```

### Prompt 4: Vòng đời đặt lịch

```text
Đọc KE_HOACH_SUA_LOI.md mục B2, B8, B9, B10, B12, B14, C16 và quy tắc Q4, Q5, Q6. File chính: BookingService.cs, LessonReminderService, các hosted service, TutorWorkspaceService.cs, TutorProfile.jsx. Trả lời bằng tiếng Việt. Viết test thất bại trước rồi mới sửa.

1. Xin nghỉ: bên còn lại duyệt hoặc từ chối được, dù người xin là học viên hay gia sư. Người gửi không tự duyệt, nhưng rút lại được. Yêu cầu chưa xử lý tự hết hạn khi buổi học bắt đầu.
2. Hạn thanh toán: tháng đầu 12 giờ sau khi gia sư duyệt; các tháng sau theo Q5. Tác vụ tự hủy phải dùng đúng hạn này. Nhắc học viên trước hạn 24 giờ.
3. Đơn AwaitingTutor tự hủy theo Q6 và báo cho cả hai bên.
4. Tự hoàn thành buổi học theo Q4. Học viên có nút khiếu nại trong 48 giờ đó; khi có khiếu nại thì giữ tiền cho admin xử lý.
5. Chỉ đặt được với gia sư đang công bố hồ sơ và tài khoản Active. Không xóa hoặc sửa ca đang có đơn AwaitingTutor.
6. Kiểm tra trùng lịch cho Chủ nhật: dữ liệu có cả 0 và 7. Dùng một hàm chuẩn hóa chung.
7. Thời gian: lưu UTC, so sánh ngày giờ học theo giờ Việt Nam. Tạo một lớp thời gian dùng chung, có thể giả lập trong test, rồi thay DateTime.Now/Today trong các service. Trước khi đổi cột nào, xác định cột đó đang lưu giờ gì và nói rõ nếu dữ liệu cũ bị lệch.
8. Đặt nhiều buổi: thêm endpoint tạo cả gói trong một transaction, thành công hết hoặc không tạo gì. TutorProfile.jsx dùng endpoint này. ConfirmBatch và CancelMonth trả về danh sách buổi thành công và thất bại kèm lý do.
9. BookingService.ListMineAsync không gọi Google Meet trong request GET. Chuyển sang tác vụ nền.
10. LessonReminderService: kiểm tra đã nhắc theo từng người nhận, để cả học viên và gia sư đều được nhắc.

Hoàn thành khi: có test cho mục 1 đến 8 và 10; toàn bộ dotnet test và vite build đạt.
```

### Prompt 5: Lỗi hiển thị trên điện thoại

```text
Đọc KE_HOACH_SUA_LOI.md mục C1, C2, C3, C9, C10, C20. Frontend React 19 + Tailwind 4 ở src/. Trả lời bằng tiếng Việt. Giữ nguyên phong cách màu navy/teal hiện tại.

1. Navbar.jsx, học viên ở màn hình dưới 640px: header đang tràn 48px ở 375px (63px ở 360px), nút menu bị đẩy ra ngoài. Chỉ ẩn nút Yêu thích thì vẫn tràn 19px ở 360px. Đưa Yêu thích và ảnh đại diện vào menu di động, giảm khoảng cách, giữ chuông, tin nhắn, giỏ hàng và nút menu.
2. Menu di động: thêm Đăng nhập khi chưa đăng nhập; thêm Hồ sơ, Yêu thích, Đăng xuất khi đã đăng nhập; cuộn được khi dài hơn màn hình; tự đóng khi chuyển trang.
3. FindTutors.jsx: thêm grid-cols-1 cho cả thẻ main (lưới ngoài) và lưới thẻ gia sư bên trong (class "grid sm:grid-cols-2 xl:grid-cols-3 gap-5"). Thiếu một trong hai vẫn còn tràn. Kiểm tra các trang khác có cùng kiểu lưới không khai báo cột mặc định.
4. MyBookings.jsx: ô thống kê học phí không cắt số tiền trên điện thoại.
5. TutorProfile.jsx: hàng sao, số đánh giá, yêu thích, nhắn tin, báo cáo phải xuống dòng gọn, không tràn khỏi thẻ.
6. ConfirmModal.jsx: dùng chung nền với Modal.jsx (portal, z-index cao hơn navbar), đóng bằng Escape, giữ focus bên trong, trả focus khi đóng.
7. Thanh SOS: bỏ nhấp nháy liên tục, tôn trọng prefers-reduced-motion. Chữ có nội dung cần đọc tối thiểu 12px.

Hoàn thành khi: dùng trình duyệt thật với API giả lập, kiểm tra các trang chính ở 360, 390, 768, 1366px cho khách, học viên, gia sư, admin; document.documentElement.scrollWidth không lớn hơn innerWidth ở trang nào; nút menu nằm trọn trong màn hình. Dùng tên trường và tên người dài khi thử. Gửi tôi ảnh chụp trước và sau của header, /tutors và hồ sơ gia sư.
```

### Prompt 6: Thanh toán và phiên đăng nhập phía web

```text
Đọc KE_HOACH_SUA_LOI.md mục C4, C5, C6, C12 đến C15, C17, C19. Trả lời bằng tiếng Việt. Xác nhận các mục [ĐỌC] trước khi sửa.

1. PaymentResult.jsx: không tin ?status=success trên URL. Chỉ báo thành công khi API trả Payment là Success. Khi chưa có kết quả, hiện "Đang chờ ngân hàng xác nhận" và hỏi lại vài giây một lần, tối đa 2 phút, sau đó hướng dẫn xem ở Lịch sử thanh toán. Có trạng thái riêng cho hủy và thất bại. Với gói nhiều buổi, kiểm tra tất cả các buổi. Nút nhắn tin mở đúng cuộc trò chuyện.
2. Checkout.jsx:
   - Bộ đếm lấy paymentDeadlineAt từ server; hết hạn thì khóa nút thanh toán.
   - Lấy mức hoàn tiền từ API refund-preview hoặc một nguồn chung, không viết cứng.
   - Nhận diện online khi teachingMode bắt đầu bằng "Online".
   - Các bước: Chọn lịch → (1-1: Gia sư duyệt) → Thanh toán → Vào học.
   - Đơn AwaitingTutor hiện "Đang chờ gia sư duyệt", không hiện trang lỗi.
   - Bỏ thông báo kỹ thuật kiểu "Tắt API trong Visual Studio, bấm F5".
3. Phiên đăng nhập: backend không có /api/Auth/refresh. Bỏ code refresh trong axiosClient.js. isLoggedIn() kiểm tra hạn của token. Khi nhận 401 do hết hạn, đăng xuất một lần, báo "Phiên đăng nhập đã hết hạn" và chuyển tới đăng nhập kèm đường dẫn quay lại.
4. Thay mọi navigate("/login") và <Navigate to="/login"> bằng hàm loginPath() sẵn có để quay lại đúng trang sau khi đăng nhập. Chỉ chấp nhận đường dẫn nội bộ.
5. CartContext: tải lại khi đăng nhập, xóa ngay khi đăng xuất hoặc đổi tài khoản.
6. tutorGate.js: phân biệt "chưa đạt điều kiện" với "không tải được". Khi lỗi mạng, hiện thông báo và nút thử lại, không chuyển hướng. App và Navbar dùng chung một lần tải.
7. MyBookings.jsx: thêm bộ lọc "Đã hủy" hiện lý do, người hủy, số tiền hoàn và trạng thái hoàn.
8. notificationRoute.js: thông báo rút tiền mở /wallet; ReviewReply đưa học viên tới hồ sơ gia sư đó.
9. Trang đăng nhập có đường dẫn tới /verify-email khi tài khoản chưa xác thực.

Hoàn thành khi: kiểm tra trên trình duyệt với API giả lập các tình huống: thành công, đang chờ, hủy, URL giả ?status=success, token hết hạn, API trạng thái gia sư trả 500. vite build đạt, oxlint cho src/ không có cảnh báo mới.
```

### Prompt 7: Ngôn ngữ và tính nhất quán

```text
Đọc KE_HOACH_SUA_LOI.md mục C7, C8, C11, C18, C21 và quy tắc Q7. Trả lời bằng tiếng Việt.

1. Dịch sang tiếng Việt: ResetPassword.jsx, VerifyEmail.jsx, nút Google ở trang đăng nhập, và mọi thông báo tiếng Anh trả cho người dùng trong AuthService. Tìm thêm chuỗi tiếng Anh còn sót.
2. Tạo hàm định dạng chung trong src/utils/format: ngày dd/MM/yyyy, hình thức học ("Online · Kèm 1-1", "Online · Lớp nhóm", "Trực tiếp"), vai trò, trạng thái đơn, tiền tệ. Thay các chỗ đang hiện 2026-12-29, Online-PRIVATE, Student, Verified.
3. Thống nhất khái niệm "tháng học phí" cho giỏ hàng, lịch học và dashboard học viên. Dùng một hàm chung, lấy mốc là buổi đầu tiên của gói, tính trên toàn bộ buổi của gói để kỳ không đổi theo trang.
4. Thống nhất đơn vị giá: kiểm tra giá đang tính theo buổi hay theo giờ ở backend, rồi sửa AiDiagnosis.jsx (đang ghi ₫/h) và mọi nơi khác cho khớp.
5. Bỏ số liệu viết cứng như "Hơn 50.000+ buổi học mỗi tuần". Dùng số thật từ API hoặc câu không có số.
6. Nhóm học theo Q7: giao diện, API và nội dung phải nói cùng một điều. Nếu chỉ gia sư tạo nhóm thì chặn ở server và gỡ trang chào thầu không còn đường vào.
7. Admin: ghi chú hoàn SOS nói 30 phút nhưng code dùng 10 phút. Lấy từ một giá trị cấu hình chung.

Hoàn thành khi: không còn chuỗi tiếng Anh trên các trang người dùng nhìn thấy, trừ tên riêng; vite build và dotnet test đạt; gửi tôi bảng các chuỗi đã đổi.
```

### Prompt 8: Dọn dẹp, tài liệu và CI

```text
Đọc KE_HOACH_SUA_LOI.md phần "Chất lượng dự án". Trả lời bằng tiếng Việt.

1. Database: tạo EF Core migration ban đầu khớp với model hiện tại, kèm dữ liệu mẫu tối thiểu. Dự án hỗ trợ cả SQL Server và PostgreSQL, nên đề xuất cách tổ chức migration trước khi làm. Thử trên database tạm mới tạo, không đụng TutorPlatformDB của tôi. Nêu cách áp dụng cho database đã có dữ liệu.
2. Viết lại HUONG_DAN_CHAY_DU_AN.md rồi làm đúng theo từng bước để chắc chắn chạy được từ bản clone sạch.
3. CI: chạy toàn bộ TutorPlatform.Tests, oxlint cho src/ (bỏ qua public/vnpt-ekyc) và vite build.
4. Xóa hàm API phía frontend không có route backend và không nơi nào gọi: become-tutor, identity/profile, xóa ảnh CCCD/khuôn mặt, members/{id}/remove. Xóa state và hàm không dùng trong TutorProfile.jsx.
5. tutor-platform-client/ là bản cũ: liệt kê khác biệt với src/ và hỏi tôi trước khi xóa.
6. Bổ sung tiêu đề trang riêng cho từng trang. Sửa theme-color trong index.html cho khớp màu navy.

Hoàn thành khi: CI chạy đủ test, tài liệu đã thử thật, vite build và dotnet test đạt.
```

## 5. Phạm vi chưa kiểm tra

- Chưa chạy với backend và database thật, vì khi khởi động backend tự sửa dữ liệu và tự hủy đơn quá hạn. Chưa thử PayOS, VNPT eKYC, Google Meet, Gemini và gửi email thật.
- Ảnh chụp chỉ lấy phần đầu trang. Cửa sổ popup, phần cuối trang và phiên SOS đang diễn ra chưa được xem bằng mắt.
- Trang làm bài test của gia sư, bảng tin nhóm và một số tab quản trị mới xem lướt, có thể còn lỗi nhỏ.
