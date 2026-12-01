# Bảng đối chiếu chức năng SSR và FE

Nguồn: spec `docs/superpowers/specs/2026-11-30-power-automate-site-design.md` mục 6.1 và 6.2, kiểm lại với `apps/api/src/site/render/{punch,request,report,view}.ts` và `apps/api/src/site/pages/*.ts`.
Task 8 chỉ được xóa SSR khi mọi dòng đã tích. Chữ hiển thị giữ y nguyên bản SSR (nguồn chữ ghi ở cột đầu khi cần). Tên trang/component là tên dự kiến, test là tên dự kiến (`file › kịch bản`).

| Chức năng | Trang / component FE (dự kiến) | Test phủ | Xong |
| :--- | :--- | :--- | :---: |
| **6.1 Hôm nay** | | | |
| Khối chấm công của 2 ca: Check-in và Check-out từng ca (`punches` của `/api/today`) | `pages/Today.tsx` + `components/ViewCard.tsx` | `Today.test.tsx › hiển thị khối chấm công theo thứ tự` | [x] |
| Nút của khung đang mở (Check-in, Xác nhận check-out) | `ViewCard.tsx` (checkIn/checkOut `open`) dùng `Button size="punch"` | `Today.test.tsx › khung đang mở có nút Check-in`, `ViewCard.test.tsx › xác nhận check-out gửi choice=confirm` | [x] |
| Khung chưa mở (`opensAt` khác null): tiêu đề và "Mở lúc HH:MM", không nút | `Today.tsx` (tách khung chưa mở trước khi dựng `ViewCard`) | `Today.test.tsx › khung chưa mở hiện "Mở lúc 12:00" và không có nút` | [x] |
| Không có ca: "Hôm nay bạn không có ca chấm công." | `Today.tsx` | `Today.test.tsx › không có khối nào thì hiện không có ca` | [x] |
| Logwork hôm nay trên Check-out chiều: danh sách `[giờ] nhóm — nội dung (trạng thái)` | `ViewCard.tsx` (khối logwork) | `ViewCard.test.tsx › check-out chiều hiện logwork` | [x] |
| Việc cần làm: danh sách link giải trình còn hạn (`todo`) | `Today.tsx` (`Card` "Việc cần làm") | `Today.test.tsx › việc cần làm là link tới giải trình` | [x] |
| Link "Duyệt đơn (n)" khi có đơn chờ mình duyệt (`pendingCount > 0`) | `Today.tsx` | `Today.test.tsx › pendingCount > 0 hiện link Duyệt đơn` | [x] |
| Người không nhận ra (`employee: null`, không owner): "Chưa nhận ra bạn, liên hệ HR." | `Today.tsx` (dùng chung với Giải trình, Duyệt) | `Today.test.tsx › employee null hiện lời nhắn liên hệ HR` | [x] |
| Owner không có employee: link "Báo cáo hôm nay" tới `/bao-cao/ngay/<hôm nay>` | `Today.tsx` | `Today.test.tsx › owner thấy link báo cáo` | [x] |
| Trạng thái đang tải, lỗi (có Thử lại) của trang | `Today.tsx` dùng `LoadingState`, `ErrorState` | `Today.test.tsx › lỗi tải hiện Thử lại`, `Today.test.tsx › đang tải hiện trạng thái đang tải` | [x] |
| **6.1 Giải trình** (`/giai-trinh/<ngày>/<loại>[/<ca>]`) | | | |
| Dữ kiện: Ngày, Vấn đề, Hạn chót (ngày giờ) | `pages/Explanation.tsx` + `ViewCard.tsx` (explanation) | `Explanation.test.tsx › hiện ngày, vấn đề, hạn chót` | [x] |
| Form: Lý do (select, bắt buộc, danh sách theo `MISSING_PUNCH`/`NO_LOGWORK`), Ghi chú chi tiết (tối đa 1000), nút "Gửi giải trình" | `ViewCard.tsx` (explanation `open`) dùng `FormField`, `NativeSelect`, `Textarea` | `Explanation.test.tsx › form có danh sách lý do theo loại và ghi chú tối đa 1000`, `Explanation.test.tsx › gửi form gọi POST /api/actions đúng body và hiện view trả về`, `Explanation.test.tsx › NO_LOGWORK gửi shift rỗng`, `Explanation.test.tsx › chưa chọn lý do thì báo lỗi cạnh ô và không gửi`, `Explanation.test.tsx › thẻ không hợp lệ hiện đúng câu của API` | [x] |
| Gợi ý `hint` của trạng thái open | `ViewCard.tsx` | `ViewCard.test.tsx › hint hiện cảnh báo` | [x] |
| Đã gửi: "Đã gửi giải trình. Trạng thái: <trạng thái>." không còn form | `ViewCard.tsx` (`submitted`) | `Explanation.test.tsx › đơn đã nộp hiện trạng thái, không còn nút` | [x] |
| Quá hạn: "Đã quá hạn nộp giải trình." | `ViewCard.tsx` (`expired`) | `ViewCard.test.tsx › giải trình quá hạn` | [x] |
| Đã bổ sung mốc: "Mốc giờ đã được bổ sung, không cần giải trình nữa." | `ViewCard.tsx` (`resolved`) | `ViewCard.test.tsx › giải trình đã bổ sung` | [x] |
| Chưa tới 18:00 ngày đó: hiện chữ `notOpen` của API | `Explanation.tsx` | `Explanation.test.tsx › chưa mở hiện text của API` | [x] |
| Tham số sai: 404; chưa nhận ra: lời nhắn liên hệ HR | `Explanation.tsx` + `NotFound` | `Explanation.test.tsx › tham số sai vào 404`, `Explanation.test.tsx › chưa nhận ra hiện lời nhắn liên hệ HR, không gọi API` | [x] |
| **6.1 Duyệt** (`/duyet`, `/duyet/<mã đơn>`) | | | |
| Danh sách đơn chờ: Người nộp, Loại đơn, Ngày, Ca (— nếu không có), link Xem | `pages/Approvals.tsx` dùng `DataTable stack` | `Approvals.test.tsx › liệt kê đơn chờ kèm link Xem` | [x] |
| Danh sách trống: "Không có đơn chờ bạn duyệt." | `Approvals.tsx` dùng `EmptyState` | `Approvals.test.tsx › không có đơn hiện lời nhắn` | [x] |
| Admin thấy thêm mọi đơn chờ để duyệt thay (server lọc, FE hiện đúng danh sách nhận được) | `Approvals.tsx` | `Approvals.test.tsx › hiện đúng các đơn API trả`, `Approvals.test.tsx › người xem không có hồ sơ nhân viên hiện lời nhắn liên hệ HR, không gọi API`, `Approvals.test.tsx › lỗi tải hiện Thử lại và tải lại được`, `Approvals.test.tsx › đang tải hiện trạng thái đang tải` | [x] |
| Chi tiết đơn: Người nộp (mã, Unit), Ngày, Ca, Giờ OT, Lý do (— nếu trống), "Báo trước: Có" | `pages/ApprovalDetail.tsx` + `ViewCard.tsx` (approval) | `ApprovalDetail.test.tsx › hiện tóm tắt đơn`, `ApprovalDetail.test.tsx › lý do trống hiện dấu gạch, không báo trước và không ca thì ẩn dòng` | [x] |
| Chi tiết: Ghi chú, In/Out sáng, In/Out chiều (— nếu thiếu), "Chưa có bản ghi chấm công", OTStart/OTEnd | `ViewCard.tsx` | `ApprovalDetail.test.tsx › hiện các mốc và OT`, `ApprovalDetail.test.tsx › chưa có bản ghi chấm công`, `ApprovalDetail.test.tsx › mốc hoặc giờ quyết null/sai không hiện Invalid Date` | [x] |
| Nút Duyệt; Từ chối kèm ghi chú (tối đa 500, không bắt buộc) | `ViewCard.tsx` (approval `pending`) dùng `Dialog` cho ghi chú từ chối | `ApprovalDetail.test.tsx › Duyệt gọi POST /api/actions đúng body và hiện trạng thái đã duyệt, không còn nút`, `ApprovalDetail.test.tsx › từ chối gửi decision=reject kèm note`, `ApprovalDetail.test.tsx › từ chối không ghi chú vẫn gửi được (ghi chú không bắt buộc)`, `ApprovalDetail.test.tsx › hủy hộp từ chối thì không gửi gì` | [x] |
| Chặn Duyệt `LATE_GRACE` khi tuần đã dùng ân hạn: nút Duyệt disabled, cảnh báo, Từ chối vẫn bấm được | `ViewCard.tsx` (`approveBlocked: 'WEEK_USED'`) | `ApprovalDetail.test.tsx › WEEK_USED khóa nút Duyệt, hiện cảnh báo, Từ chối vẫn bấm được` | [x] |
| Đã quyết: "Đã duyệt/Đã từ chối bởi <tên> lúc HH:MM", không còn nút | `ViewCard.tsx` (`decided`) | `ApprovalDetail.test.tsx › đơn decided hiện trạng thái, không còn nút`, `ApprovalDetail.test.tsx › đơn do người khác duyệt lúc mở trang: kết quả POST hiện trạng thái trả về, không giả định còn chờ` | [x] |
| Ghi bản ghi lỗi (`retry`): "Chưa cập nhật được bản ghi, bấm lại để thử." và nút "Thử cập nhật lại" | `ViewCard.tsx` (`decided.retry`) | `ApprovalDetail.test.tsx › retry hiện nút thử lại và gửi lại decision=approve` | [x] |
| Người nộp xem đơn còn chờ: "Bạn không có quyền quyết đơn này." không nút | `ViewCard.tsx` (`forbidden`) | `ApprovalDetail.test.tsx › forbidden không có nút` | [x] |
| Đơn không có hoặc không phải người duyệt/nộp: 404 | `ApprovalDetail.tsx` + `NotFound` | `ApprovalDetail.test.tsx › 404 vào trang không tìm thấy`, `ApprovalDetail.test.tsx › lỗi tải khác hiện Thử lại`, `ApprovalDetail.test.tsx › người xem không có hồ sơ nhân viên hiện lời nhắn liên hệ HR, không gọi API` | [x] |
| **6.1 Chấm hộ** (`/admin/cham-ho`) | | | |
| Phạm vi: "1 nhân viên (ghi đè mốc đã có)" hoặc "Toàn bộ công ty (chỉ điền mốc còn trống)" | `pages/AdminProxy.tsx` dùng `RadioGroup`, `ChoiceRow` | `AdminProxy.test.tsx › chọn phạm vi toàn công ty gửi mode=all, không kèm nhân viên` | [x] |
| Nhân viên (select "mã - tên (Unit)", bỏ trống khi toàn công ty), Mốc (4 mốc `SLOT_LABELS`) | `AdminProxy.tsx` dùng `NativeSelect` | `AdminProxy.test.tsx › chấm hộ 1 người gửi đúng body`, `AdminProxy.test.tsx › form có phạm vi, danh sách nhân viên, bốn mốc, ngày và giờ mặc định là bây giờ`, `AdminProxy.test.tsx › chấm hộ 1 người mà chưa chọn nhân viên thì báo lỗi và không gửi` | [x] |
| Ngày (mặc định hôm nay), Giờ ghi nhận (mặc định bây giờ), Lý do bắt buộc tối đa 500 | `AdminProxy.tsx` dùng `FormField`, `Input`, `Textarea` | `AdminProxy.test.tsx › lý do bắt buộc: để trống hoặc toàn dấu cách thì báo lỗi cạnh ô và không gửi` | [x] |
| Kết quả hiện ngay trên trang (message hoặc view), không tải lại | `AdminProxy.tsx` | `AdminProxy.test.tsx › hiện message trả về, form giữ nguyên để chấm tiếp`, `AdminProxy.test.tsx › lỗi gửi hiện câu báo lỗi của API` (kết quả `view` notice: xem `chấm hộ 1 người gửi đúng body`) | [x] |
| Không phải Admin: "Chỉ Admin dùng được trang này." (403) | `components/ForbiddenState.tsx` (7d có thể gộp vào `pages/Forbidden.tsx`) | `AdminProxy.test.tsx › không phải Admin hiện 403` | [x] |
| **6.1 Xuất công** (`/admin/xuat-cong`) | | | |
| Chọn tháng `MM/YYYY` (mặc định tháng hiện tại), nút "Xuất công" | `pages/AdminExport.tsx` | `AdminExport.test.tsx › gửi tháng đã nhập thành YYYY-MM tường minh`, `AdminExport.test.tsx › tháng mặc định là tháng hiện tại theo giờ VN, dạng MM/YYYY`, `AdminExport.test.tsx › tháng một chữ số được thêm số 0`, `AdminExport.test.tsx › tháng "%s" không hợp lệ: báo lỗi cạnh ô, không gửi` (rỗng, sai dạng, tháng 13/00) | [x] |
| "Đang tạo…" rồi link "Mở file bảng công tháng <MM/YYYY>" | `AdminExport.tsx` + `ViewCard.tsx` (exportReady) | `AdminExport.test.tsx › đang tạo hiện "Đang tạo…" rồi link file khi xong`, `AdminExport.test.tsx › lượt sau thay kết quả lượt trước` | [x] |
| Lỗi: hiện message; hai lượt cùng tháng chạy lần lượt (server) | `AdminExport.tsx` | `AdminExport.test.tsx › lỗi hiện message trả về`, `AdminExport.test.tsx › lỗi HTTP của API hiện câu báo lỗi, kể cả 403 khi gửi` (hàng đợi cùng tháng do server) | [x] |
| Không phải Admin: 403 | `components/ForbiddenState.tsx` | `AdminExport.test.tsx › không phải Admin hiện 403, không có form`, `AdminExport.test.tsx › owner không có hồ sơ cũng nhận 403` | [x] |
| **6.1 Báo cáo** (`/bao-cao/ngay/<ngày>`, `/bao-cao/tuan/<tuần>`) | | | |
| Tiêu đề báo cáo và các section `metrics` (bảng nhãn/giá trị), `list`, `table` | `pages/Report.tsx` dùng `Card`, `DataTable` | `Report.test.tsx › dựng đủ ba loại section` | [ ] |
| Section `list` rỗng hiện `emptyText` | `Report.tsx` | `Report.test.tsx › list rỗng hiện emptyText` | [ ] |
| Báo cáo theo vai: Admin/owner vai Admin, Head theo Unit mình, CEO vai CEO (server theo `audienceFor`) | `Report.tsx` | `Report.test.tsx › hiện báo cáo API trả` | [ ] |
| Không có vai báo cáo: "Bạn không có quyền xem báo cáo." (403) | `Report.tsx` + `Forbidden` | `Report.test.tsx › 403 hiện không có quyền` | [ ] |
| Điều hướng "← ngày/tuần trước" và "ngày/tuần sau →" (ngày ±1, tuần ±7) | `Report.tsx` (`PageHeader actions`) | `Report.test.tsx › điều hướng trước sau đổi đường dẫn` | [ ] |
| `/bao-cao` chuyển về báo cáo ngày hôm nay (giờ VN) | `pages.tsx` `ReportRedirect` | `App.test.tsx › /bao-cao redirect` (đã có từ Task 6) | [ ] |
| Link "Xem đơn" từ mục đơn chờ của báo cáo (chỉ khi người xem có `employee`; owner không có thì ẩn) | `Report.tsx` | `Report.test.tsx › Xem đơn ẩn với owner` | [ ] |
| Sai ngày/tuần trong URL: 404; đang tải, lỗi có Thử lại | `Report.tsx` + `NotFound`, `LoadingState`, `ErrorState` | `Report.test.tsx › lỗi tải hiện Thử lại` | [ ] |
| **Khung chung và điều hướng** | | | |
| Tên người xem (UPN nếu không có employee), nút Đăng xuất (form POST `/auth/logout`) | `components/ui/app-shell.tsx` | `app-shell.test.tsx` (đã có ở 7a) | [ ] |
| Điều hướng theo vai: Hôm nay; Duyệt đơn (Head/Admin/CEO); Chấm hộ, Xuất công (Admin); Báo cáo (owner, Admin, CEO, Head có Unit) | `app-shell.tsx` | `app-shell.test.tsx` (đã có ở 7a) | [ ] |
| Chưa đăng nhập (API trả 401): chuyển sang `/auth/login?returnTo=<đường dẫn + query>` để đăng nhập xong về đúng trang (link trong thông báo Teams) | `api.ts` (`request`) | `api.test.ts › 401: chuyển sang /auth/login kèm returnTo đã encode, promise không resolve` (đã có từ Task 6) | [x] |
| Trang 403 `Forbidden` và 404 `NotFound` dùng chung mọi route | `pages/Forbidden.tsx`, `pages/NotFound.tsx` | `App.test.tsx › route lạ vào NotFound` | [ ] |
| **6.2 Chấm công** | | | |
| Check-in mở: "Bấm để ghi giờ vào ca.", nút Check-in; ngày của thao tác lấy từ `view.workDate`, không phải hôm nay | `ViewCard.tsx` (checkIn `open`) | `ViewCard.test.tsx › bấm Check-in gọi POST /api/actions với workDate của view` | [x] |
| Check-in xong: "Đã check-in lúc HH:MM" (`inAt: null` không hiện "Invalid Date") | `ViewCard.tsx` (checkIn `done`) | `ViewCard.test.tsx › inAt null không hiện Invalid Date`, `Today.test.tsx › inAt null không hiện Invalid Date`, `ViewCard.test.tsx › check-in xong: giờ VN, <time> có dateTime` | [x] |
| Hỏi lý do muộn (`askReason`): "Bạn vào muộn N phút. Nhập lý do để gửi Admin xin ân hạn (có thể để trống).", ô "Lý do đi muộn" (tối đa 500), nút "Gửi lý do" | `ViewCard.tsx` (`late.askReason`) | `ViewCard.test.tsx › hỏi lý do muộn gửi verb=lateReason` | [x] |
| Muộn không đủ điều kiện ân hạn: `TOO_LATE` (từ 30 phút), `WEEK_USED` (tuần đã dùng) | `ViewCard.tsx` (`late.ineligible`) | `ViewCard.test.tsx › late ineligible hai lý do` | [x] |
| Đã gửi xin ân hạn: có báo trước hoặc đã gửi lý do; không lý do thì "Không có lý do nên không gửi đơn xin ân hạn." | `ViewCard.tsx` (`graceRequested`, `reasonSkipped`) | `ViewCard.test.tsx › late graceRequested và reasonSkipped` | [x] |
| Tan ca sớm: nút khi `canLeaveEarly`; xong thì "Đã tan ca sớm lúc HH:MM" | `ViewCard.tsx` (checkIn `done`) | `ViewCard.test.tsx › tan ca sớm: nút khi canLeaveEarly, gửi choice=early; xong thì hiện giờ`, `ViewCard.test.tsx › không canLeaveEarly thì không có nút Tan ca sớm` | [x] |
| Check-out mở: nút "Xác nhận check-out" | `ViewCard.tsx` (checkOut `open`) | `ViewCard.test.tsx › xác nhận check-out gửi choice=confirm` | [x] |
| Sau 18:00 hai lựa chọn: "Đã qua 18:00. Chọn một trong hai lựa chọn:" với "Quên bấm" và "Ghi giờ ra thực tế"; không hiện logwork ở màn này | `ViewCard.tsx` (checkOut `choices`) | `ViewCard.test.tsx › sau 18:00 hai lựa chọn, không logwork` | [x] |
| Check-out xong: "Đã check-out lúc HH:MM", logwork chiều vẫn hiện | `ViewCard.tsx` (checkOut `done`) | `ViewCard.test.tsx › check-out xong: giờ ra, logwork chiều vẫn hiện` | [x] |
| Ghi giờ ra thực tế / Quên bấm gửi đúng `choice` (`actual`, `forgot`) | `ViewCard.tsx` | `ViewCard.test.tsx › sau 18:00 hai lựa chọn, không logwork` (gửi `actual` và `forgot`) | [x] |
| Logwork chiều chưa đọc (`logwork: null`): nút "Kiểm tra logwork" (verb `recheckLogwork`) | `ViewCard.tsx` | `ViewCard.test.tsx › logwork null hiện Kiểm tra logwork, gửi verb=recheckLogwork` | [x] |
| Logwork `Không`: "[CẢNH BÁO] Hôm nay hệ thống chưa ghi nhận logwork của bạn trên ClickUp. Vui lòng cập nhật task rồi bấm Kiểm tra lại." + nút "Kiểm tra lại" | `ViewCard.tsx` | `ViewCard.test.tsx › logwork không có hiện cảnh báo và Kiểm tra lại` | [x] |
| Logwork `Lỗi đọc`: "Bot chưa đọc được logwork trên ClickUp. Việc này không tính là vi phạm của bạn." + nút "Kiểm tra lại" | `ViewCard.tsx` | `ViewCard.test.tsx › logwork lỗi đọc` | [x] |
| Thông báo hết hạn: "Đã hết hạn, vui lòng giải trình", bỏ mọi nút, giữ các mốc đã ghi ("Đã check-in lúc", "Đã tan ca sớm lúc", "Đã check-out lúc") | `ViewCard.tsx` (`expired` của checkIn/checkOut) | `ViewCard.test.tsx › hết hạn giữ mốc đã ghi, không nút` | [x] |
| Bấm khi khung vừa đóng: server từ chối, thẻ thay bằng trạng thái hết hạn kèm các mốc đã ghi | `ViewCard.tsx` (`onResult` thay view) | `Today.test.tsx › bấm khi khung vừa đóng hiện hết hạn kèm các mốc đã ghi` | [x] |
| Gửi form: `POST /api/actions`, thay card bằng `view` mới hoặc hiện `message`, không tải lại trang; nút khóa lúc đang gửi | `ViewCard.tsx` (hàm `act.run`, nút `loading` khi đang gửi) | `Today.test.tsx › bấm Check-in gọi POST /api/actions đúng body và hiện view trả về, rồi tải lại /api/today`, `ViewCard.test.tsx › nút khóa lúc đang gửi`, `ViewCard.test.tsx › kết quả message hiện ngay, thẻ giữ nguyên` | [x] |
| Sau một lượt bấm, tải lại các thẻ khác và việc cần làm: SSR dựng lại cả trang sau mỗi action, SPA không được chỉ thay thẻ vừa bấm. Ví dụ Check-in chiều khiến server tự điền Out sáng 12:00 (`AUTO_OUT_MORNING`), thẻ Check-out sáng phải hiện "Đã check-out lúc 12:00" thay vì "Đã hết hạn"; `todo` và `pendingCount` cũng làm mới | `Today.tsx` (sau `onResult` gọi lại `/api/today`) | `Today.test.tsx › check-in chiều xong thì tải lại /api/today và thẻ Check-out sáng hiện 12:00` | [x] |
| Lỗi khi gửi: hiện câu báo lỗi của API (ví dụ "Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.") | `ViewCard.tsx` (`Alert`) | `ViewCard.test.tsx › lỗi gửi hiện alert`, `Today.test.tsx › lỗi khi gửi vẫn tải lại /api/today (server có thể đã ghi một phần) và giữ alert lỗi` | [x] |
| Thẻ không hợp lệ hoặc không còn dùng được: "Thẻ không hợp lệ hoặc không còn dùng được." (`UNKNOWN_ACTION`, verb ngoài giai đoạn 1) | `ViewCard.tsx` (`Alert`) | `ViewCard.test.tsx › verb lạ hiện thẻ không hợp lệ`, `Explanation.test.tsx › thẻ không hợp lệ hiện đúng câu của API` | [x] |
| View `notice`: tiêu đề và các dòng | `ViewCard.tsx` | `ViewCard.test.tsx › notice` | [x] |
| View `exportReady`: link "Mở file bảng công tháng <tháng>" | `ViewCard.tsx` | `ViewCard.test.tsx › exportReady hiện link file` (dựng view xong ở 7b); `AdminExport.test.tsx › đang tạo hiện "Đang tạo…" rồi link file khi xong` (trang, 7c) | [x] |
| View `otPunch`: "Màn này chưa có trên site." (OT là giai đoạn 2) | `ViewCard.tsx` | `ViewCard.test.tsx › otPunch chưa có giao diện` | [x] |
