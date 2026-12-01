# Provisioning SharePoint cho HR bot

Script tạo các list, cột và thư viện `HR_Exports` theo `apps/api/src/data/schema.ts` (design mục 6). Chạy lại bao nhiêu lần cũng được: script chỉ tạo phần còn thiếu, bật thêm index và unique, thêm lựa chọn còn thiếu cho cột Choice. Script không bao giờ xóa list, cột hay lựa chọn.

## Điều kiện (E1b)

- App registration đã được IT admin consent quyền `Sites.Selected` (application).
- App được cấp role **`fullcontrol`** trên site `HR-Bot-Dev` trong lúc provisioning. Role `write` có thể không tạo được list. Provisioning xong thì hạ về `write`, vì bot chạy thật không cần `fullcontrol`.
- Regional Settings của site đặt múi giờ **UTC+07:00**, để ngày HR gõ trên cột Date-only khớp với ngày bot đọc.
- `apps/api/.env` có `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `SHAREPOINT_SITE_ID`. Không commit `.env`.

## Chạy

Chạy từ thư mục `apps/api/` (đường dẫn `scripts/...` và `.env` bên dưới tính từ đó):

```bash
# Tạo hoặc sửa schema
node --env-file=.env --import tsx scripts/provision/provision.ts

# Chỉ kiểm tra, không ghi gì
node --env-file=.env --import tsx scripts/provision/provision.ts --check

# Smoke test trên site thật (tạo rồi xóa item và file thử)
node --env-file=.env --import tsx scripts/provision/smoke.ts
```

Khi `schema.ts` có list mới (ví dụ `HR_Notifications`, hàng chờ thông báo cho flow Power Automate), chạy lại lệnh tạo schema ở trên trên site đã provision. Script chỉ tạo list và cột còn thiếu, không đụng dữ liệu đang có. Service không khởi động khi site thiếu list.

Mã thoát:

| Mã | Nghĩa |
| :--- | :--- |
| 0 | Schema khớp |
| 1 | `--check` thấy lệch, hoặc có cột sai kiểu (`SAI KIỂU`), hoặc đọc lại sau khi ghi vẫn còn thay đổi chưa áp dụng (`CHƯA ÁP DỤNG`, Graph nhận lệnh mà site không đổi). Script không tự sửa cột sai kiểu; chủ site xem lại cột đó |
| 2 | Còn bước làm tay (`LÀM TAY`), xem bên dưới |

## Các bước làm tay

Script in từng bước kèm tên list và tên cột. Làm xong thì chạy lại script tới khi trả 0.

1. **Cột multi-choice (`HR_Attendance_Records.SourceAudit`, `HR_Attendance_Records.Flags`).** Graph v1.0 không có cờ cho biết cột Choice có chọn được nhiều giá trị hay không. Vì vậy script ghi thử 2 giá trị vào một item tạm (`Title = PROVISION-PROBE`), đọc lại, rồi xóa item đó. Nếu không đạt:
   1. vào List settings của `HR_Attendance_Records`, xóa cột vừa được script tạo;
   2. tạo lại cột kiểu **Choice**, tên đúng như cũ, đủ các lựa chọn script in ra, bật **Allow multiple selections**;
   3. chạy lại script.

   Cột tạo tay đọc qua Graph không có facet kiểu, và script coi cột như vậy là đạt mà không cần ghi thử.
2. **Cột `Title`.** Nếu Graph từ chối sửa cột `Title`, vào List settings > Title và đặt theo đúng giá trị script in ra:
   - `HR_Attendance_Records`, `HR_Requests`, `HR_Bot_State`, `HR_Notifications`: Indexed, Enforce unique values;
   - `HR_Employees`, `HR_Leaves`, `HR_Holidays`, `HR_Adjustment_Logs`: bỏ Require.
3. **Cột sai kiểu.** Script không đổi kiểu cột đã có. Nếu cột không có dữ liệu thật, chủ site xóa cột rồi chạy lại script để tạo đúng kiểu.

## Những điều chỉ xác minh được trên site thật

Smoke test (`smoke.ts`) in ra các giá trị dưới đây. Ghi lại vào phần Kết quả DoD của plan `p1-sharepoint-store`, và sửa `FakeGraph` nếu site thật khác:

- status và body của lỗi trùng `Title` (FakeGraph mặc định trả 400);
- giá trị thô của cột Date-only;
- ngày đọc được từ item `HR_Holidays` do người nhập tay;
- định nghĩa cột multi-choice mà Graph trả về (có facet `choice` hay không);
- cột DateTime có giữ mili giây hay không (repo luôn ghi tới giây);
- `PATCH …/items/{id}/fields` có trả `@odata.etag` không (repo cần giá trị này; thiếu thì báo lỗi dù đã ghi xong);
- ghi `null` (DateTime) và `[]` (multi-choice) có xóa được giá trị không (smoke bước 7);
- tên nội bộ của các cột `Name`, `Type`, `Date` có giữ đúng như script yêu cầu không (bước 1 và 10 sẽ lỗi nếu bị đổi).

Smoke không in, phải kiểm tay sau lần provisioning đầu: cột `AttendanceRequired`, `LogworkRequired`, `Active` của `HR_Employees` có mặc định `Yes` trong List settings (script gửi `defaultValue: { "value": "1" }`, chưa xác minh Graph nhận `"1"` hay `"true"`), và một item thêm trên giao diện mà không đụng tới các cột này thì cả ba là `Yes`. Script chỉ đặt mặc định lúc tạo cột; `--check` không kiểm mặc định.

Lưu ý với `--check`: cột multi-choice đọc về còn facet `choice` được báo `CHƯA KIỂM` (mã 1), vì chỉ probe (có ghi) mới biết cột chọn được nhiều giá trị hay không. Nếu smoke bước 11 cho thấy cột làm tay vẫn có facet `choice`, giả định "cột multi-choice không có facet" sai và quy tắc này phải sửa.
