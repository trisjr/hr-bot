# Dựng flow Power Automate gửi thông báo Teams

Tài liệu cho owner. HR bot không còn dùng App registration trong Entra ID, nên mọi thông báo Teams (nhắc chấm công, giải trình, duyệt đơn, báo cáo, link đăng nhập site) đi qua một flow Power Automate do owner dựng:

1. Service gọi `POST` tới URL của flow, kèm header `X-HR-Secret` và body JSON `{ key, recipient, kind, card }`.
2. Flow kiểm secret, gửi `card` (một Adaptive Card) vào chat 1-1 giữa Flow bot và `recipient`.
3. Flow trả mã HTTP cho service biết đã gửi được hay chưa (bảng ở mục 6).

Flow quyết định cả hướng làm của bản này: nếu tenant chặn trigger HTTP hoặc chặn app Workflows thì cách gửi này không dùng được. Vì vậy owner làm theo thứ tự: hỏi quản trị tenant (mục 1), dựng flow (mục 2), lưu URL và secret (mục 3), chạy thử và gửi lại bảng kết quả (mục 4, 5).

Teams chỉ cho mỗi connection Flow bot gửi khoảng **25 tin mỗi 5 phút** (đo ngày 01/12: tin thứ 24-25 trong 5 phút bị từ chối với lỗi 429). Lúc 08:00 có khoảng 120 thông báo, nên cần **nhiều bản flow giống hệt nhau, mỗi bản một connection Teams riêng** (mục 2.7); service chia tin cho các bản.

> Tên nút và tên màn hình dưới đây lấy theo tài liệu Microsoft Learn và giao diện designer mới (2025-2026). Giao diện Power Automate đổi khá thường xuyên. Chỗ nào đánh dấu **[cần kiểm]** là chỗ tài liệu Microsoft không ghi rõ: owner làm theo tên gần nhất trên màn hình và ghi lại tên thật vào bảng ở mục 5.

## 1. Hỏi quản trị tenant trước

Gửi quản trị Microsoft 365 / Power Platform của công ty hai câu hỏi sau. **Một trong hai câu trả lời là "không" thì dừng, không dựng flow, báo lại cho người build** (khi đó phải chọn hướng khác).

| # | Câu hỏi | Vì sao cần |
| :--- | :--- | :--- |
| 1 | Chính sách DLP (Data policies) của Power Platform ở môi trường mà owner dựng flow có cho phép trigger **"When an HTTP request is received"** (connector **Request**) với tùy chọn **"Who can trigger the flow?" = "Anyone"** không? | Service gọi flow bằng URL có chữ ký, không có token Entra. Hai tùy chọn còn lại ("Any user in my tenant", "Specific users in my tenant") bắt buộc người gọi gửi token OAuth của Entra, mà ta không có App registration. Microsoft Learn ghi "Anyone" là thiết lập kiểu cũ (legacy) nhưng vẫn còn; quản trị có thể chặn trigger này trong DLP. |
| 2 | App **Workflows** (tên cũ: Power Automate) có được bật ở trạng thái **Allow** trong Teams admin center không? | Action "Post card in a chat or channel" của connector Teams cần app này được phép thì mới gửi được tin. |

Hỏi thêm (không chặn, nhưng cần biết):

- Tenant là tenant thương mại (commercial), không phải GCC/GCCH/DoD. Flow bot không dùng được ở tenant chính phủ.
- Owner có license **Power Automate Premium** (hoặc gói khác có connector Premium). Trigger HTTP và action Response là Premium.

## 2. Dựng flow

Toàn bộ flow có 5 bước:

```
When an HTTP request is received
└─ Condition: header X-HR-Secret đúng?
   ├─ True
   │  ├─ Post card in a chat or channel   (Flow bot, chat 1-1 với recipient)
   │  ├─ Response 200                     (chạy khi Post card thành công)
   │  └─ Condition: Teams báo 429?        (chạy khi Post card "has failed" / "has timed out")
   │     ├─ True:  Response 429 + Retry-After
   │     └─ False: Response 502
   └─ False
      └─ Response 401
```

> **BẮT BUỘC có bước Response ở mọi nhánh.** Flow không có bước Response thì trigger trả ngay **202** cho service, trước khi gửi thẻ. Service không biết thẻ đã đi hay chưa, nên ghi thông báo đó là `Lỗi` và **không gửi lại** (để tránh một tin đến nhiều lần). Thiếu Response là mọi thông báo đều thành `Lỗi`.

### 2.0 Chuẩn bị secret

Tạo một chuỗi ngẫu nhiên làm secret (trên VPS hoặc máy có `openssl`):

```bash
openssl rand -hex 32
```

Giữ chuỗi này để dán vào bước 2.2 và vào `/etc/hr-bot.env` ở mục 3. Không gửi qua chat, email.

### 2.1 Tạo flow và trigger HTTP

1. Vào [make.powerautomate.com](https://make.powerautomate.com), chọn đúng môi trường (Environment) mà quản trị đã xác nhận ở mục 1.
2. **Create** → **Instant cloud flow** → chọn **Skip** (bỏ qua chọn trigger) hoặc chọn thẳng trigger **"When an HTTP request is received"** nếu có trong danh sách. Đặt tên flow, ví dụ `HR Bot - Notify`.
3. Bấm vào trigger **"When an HTTP request is received"** (connector **Request**). Trong phần tham số:
   - **Who can trigger the flow?**: chọn **Anyone**.
   - **Request Body JSON Schema**: dán schema dưới đây.
   - **Method** (nếu có, nằm trong phần tham số nâng cao): `POST`. **[cần kiểm]**: có bản designer không hiện ô này; để trống cũng được.

```json
{
  "type": "object",
  "properties": {
    "key": { "type": "string" },
    "recipient": { "type": "string" },
    "kind": { "type": "string" },
    "card": { "type": "object" }
  },
  "required": ["key", "recipient", "kind", "card"]
}
```

Ý nghĩa các trường:

| Trường | Nội dung |
| :--- | :--- |
| `key` | Mã duy nhất của thông báo. Flow không bắt buộc dùng; có thể dùng để tự chống trùng nếu muốn. |
| `recipient` | Email (UPN) Microsoft 365 của người nhận. |
| `kind` | Loại thông báo (`CHECK_IN`, `EXPLANATION`, `LOGIN_LINK`, ...). Chỉ để xem trong lịch sử chạy. |
| `card` | Adaptive Card 1.4 hoàn chỉnh: tiêu đề, 1-3 dòng chữ và đúng một nút `Action.OpenUrl` mở trang trên site. |

URL của trigger chỉ hiện **sau khi lưu flow lần đầu** (mục 2.6).

### 2.2 Kiểm header `X-HR-Secret`

1. Bấm **+** dưới trigger → thêm action **Condition** (nhóm **Control**).
2. Ô bên trái: chọn **Expression** (biểu tượng *fx*) và nhập:

   ```
   triggerOutputs()?['headers']?['X-HR-Secret']
   ```

3. Toán tử: **is equal to**.
4. Ô bên phải: dán secret đã tạo ở 2.0.

Lưu ý: secret nằm thẳng trong flow, nên ai được quyền sửa flow (co-owner) sẽ thấy nó. Không thêm co-owner nếu không cần.

### 2.3 Nhánh False: trả 401

Trong nhánh **False** thêm action **Response** (connector **Request**, Premium):

- **Status Code**: `401`
- **Body**: `{"error":"unauthorized"}`

Không thêm action nào khác trong nhánh này: secret sai thì không gửi gì.

### 2.4 Nhánh True: gửi thẻ

Trong nhánh **True** thêm action **Post card in a chat or channel** (connector **Microsoft Teams**). Đăng nhập connector bằng tài khoản owner nếu được hỏi.

| Ô | Giá trị |
| :--- | :--- |
| **Post as** | **Flow bot** |
| **Post in** | **Chat with Flow bot** |
| **Recipient** | Dynamic content `recipient` của trigger (hoặc expression `triggerBody()?['recipient']`) |
| **Adaptive Card** | Expression `triggerBody()?['card']` |

- **[cần kiểm]** Ô **Adaptive Card**: có bản designer nhận object, có bản đòi chuỗi JSON. Nếu lưu flow bị báo lỗi kiểu dữ liệu, hoặc chạy thử (a) mà thẻ hiện ra trống/lỗi, đổi expression thành `string(triggerBody()?['card'])`. Ghi lại cách nào chạy được vào bảng mục 5.
- **[cần kiểm]** Ô **Recipient** có thể là ô chọn người; bấm vào ô rồi chọn nhập giá trị tùy ý (custom value) để đưa dynamic content vào.

Tắt thử lại tự động của action này:

1. Mở **Settings** của action **Post card in a chat or channel**.
2. Mục **Retry policy**: chọn **None**. **[cần kiểm]**: tên mục và vị trí có thể khác trong designer mới.

Lý do: mặc định action Premium tự thử lại tới 12 lần, giãn tới khoảng 1 giờ. Trong lúc đó flow không trả lời, service hết thời gian chờ (30 giây) và tự gửi lại, nên một thông báo có thể đến nhiều lần. Service đã có cơ chế thử lại riêng (2, 4, 8, 16 phút), flow chỉ cần báo lỗi ngay.

### 2.5 Nhánh True: trả 200 hoặc 502

Vẫn trong nhánh **True**, ngay dưới **Post card in a chat or channel**:

**a) Response 200** (thành công)

Thêm action **Response**:

- **Status Code**: `200`
- **Body**: `{"ok":true}`

Giữ **Run after** mặc định (chạy khi bước trước **is successful**).

**b) Nhánh lỗi: Condition "Teams báo 429?"**

Thêm một action **Condition** song song với Response 200, cùng nằm ngay dưới Post card. **[cần kiểm]** Trong designer mới: di chuột vào mũi tên giữa Post card và Response 200, bấm **+** → **Add a parallel branch**. Nếu không tìm thấy, có thể đặt Condition ngay dưới Response 200 rồi sửa Run after như sau, kết quả vẫn đúng vì khi Post card thành công thì Condition bị bỏ qua, khi Post card lỗi thì Response 200 bị bỏ qua.

- Mở **Settings** của Condition → **Run after**: chọn **Post card in a chat or channel**, tích **has failed** và **has timed out**, bỏ tích **is successful**.
- Ô bên trái, chọn **Expression** (*fx*):

  ```
  outputs('Post_card_in_a_chat_or_channel')?['statusCode']
  ```

- Toán tử **is equal to**. Ô bên phải **cũng nhập bằng *fx***: `429`. Gõ thẳng `429` vào ô thì designer có thể coi là chuỗi, so với số 429 không bao giờ bằng, và mọi lỗi 429 thành 502 (đã gặp khi thử ngày 01/12).

Khi bị giới hạn tốc độ, Post card lỗi với body dạng `{"statusCode":429,"message":"Rate limit is exceeded. Try again in 16 seconds. ..."}` (đã thấy khi chạy thử ngày 01/12).

**c) Nhánh True của Condition: Response 429**

Thêm action **Response**:

- **Status Code**: `429`
- **Headers**: `Retry-After` = expression

  ```
  if(contains(string(outputs('Post_card_in_a_chat_or_channel')?['body']?['message']), 'Try again in '), first(split(last(split(string(outputs('Post_card_in_a_chat_or_channel')?['body']?['message']), 'Try again in ')), ' ')), '60')
  ```

  Lấy số giây trong câu "Try again in N seconds", không có thì `60`.
- **Body**: `{"error":"Teams rate limit"}`

Nhờ bước này service biết là bị giới hạn: tạm ngừng gọi riêng bản flow này tới hết `Retry-After`, chuyển tin sang bản flow khác, và **không tính** là một lần gửi lỗi. Thiếu bước này thì 429 thành 502, mỗi lần bị giới hạn bị tính là một lần thử, dồn nhiều có thể hết 5 lần thử và thông báo thành `Lỗi`.

**d) Nhánh False của Condition: Response 502** (gửi thẻ lỗi vì lý do khác)

Thêm action **Response**:

- **Status Code**: `502`
- **Headers**: `Content-Type` = `application/json`
- **Body**: chọn **Expression** và nhập:

  ```
  addProperty(json('{}'), 'error', coalesce(outputs('Post_card_in_a_chat_or_channel')?['body']?['error']?['message'], string(outputs('Post_card_in_a_chat_or_channel')?['body']), 'Post card failed'))
  ```

  Kết quả là body dạng `{"error":"<lỗi>"}`. Dùng expression thay cho gõ tay `{"error":"..."}` để lỗi có dấu ngoặc kép không làm hỏng JSON.

- `Post_card_in_a_chat_or_channel` là tên nội bộ của action (tên hiển thị, dấu cách thành `_`). Đổi tên action thì phải sửa theo trong cả ba expression của mục này. Expression body 502 đã chạy đúng khi thử ngày 01/12.

Khi Post card lỗi, lịch sử chạy (run history) của flow vẫn hiện **Failed** dù Response 429 hoặc 502 đã chạy. Đó là bình thường.

### 2.6 Lưu và lấy URL

1. Bấm **Save**.
2. Mở lại trigger **When an HTTP request is received**, copy ô **HTTP URL** (nút copy cạnh ô). **[cần kiểm]** tên ô trên màn hình.
3. URL đúng có dạng `https://<...>.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/<id>/triggers/manual/paths/invoke?...`. Từ cuối 2025, Microsoft chuyển URL trigger HTTP từ domain `logic.azure.com` sang `environment.api.powerplatform.com`; URL có `logic.azure.com` là dạng cũ, đã ngừng hoạt động. Nếu thấy URL dạng cũ thì lưu lại flow và copy lại; vẫn dạng cũ thì báo lại.
4. Phần sau dấu `?` chứa chữ ký (`sig`) cho phép gọi flow. Copy nguyên cả chuỗi.

### 2.7 Nhân bản flow cho đủ tốc độ

Mỗi connection Teams gửi được khoảng 25 tin mỗi 5 phút. Cần khoảng **5 bản flow** để 120 tin lúc 08:00 đi hết trong khoảng 5 phút (ít bản hơn vẫn chạy, chỉ chậm hơn: 1 bản mất khoảng 24 phút).

1. Dựng xong và chạy thử đạt bản đầu tiên (mục 4).
2. Ở danh sách **My flows**, mở menu **...** của flow → **Save As** (tạo bản sao). Đặt tên `HR Bot - Notify 2`, `3`, ... **[cần kiểm]** tên lệnh; bản sao thường ở trạng thái tắt, bật lên (**Turn on**).
3. Trong bản sao, mở action **Post card in a chat or channel** → đổi connection (menu **...** của action hoặc mục **Connections** **[cần kiểm]**) sang **một connection Microsoft Teams mới**. Mỗi bản flow một connection riêng, không dùng chung.
   - Nên đăng nhập connection mới bằng **tài khoản khác** (ví dụ tài khoản dịch vụ hoặc của người khác trong công ty có Teams). Tin vẫn hiện là từ **Workflows**, người nhận không thấy khác biệt.
   - **[cần kiểm]** Chưa rõ giới hạn 25 tin tính theo connection hay theo tài khoản. Nếu tạo thêm connection bằng chính tài khoản owner, bài thử (f) ở mục 4 sẽ cho biết có tăng được tốc độ không.
4. Giữ nguyên secret ở bước Condition: mọi bản dùng **cùng một secret**.
5. Lưu, copy URL của từng bản (mục 2.6). Mỗi bản có URL khác nhau.
6. Sửa flow sau này (đổi secret, sửa bước) thì sửa **tất cả** các bản.

### 2.8 Giới hạn đồng thời của trigger

Service gọi tối đa **5 request cùng lúc** (cộng mọi bản flow), chia vòng tròn cho các bản đang không bị tạm dừng, và chờ mỗi request tối đa **30 giây**. Vì vậy:

- **Để mặc định** phần **Concurrency control** trong **Settings** của trigger **When an HTTP request is received** (tắt, flow chạy song song không giới hạn). **[cần kiểm]** tên mục trên designer mới.
- Nếu bật thì đặt **Degree of parallelism** ít nhất là **5**. Đặt thấp hơn thì các lần gọi dư phải xếp hàng trong Power Automate; xếp quá 30 giây là service tính hết giờ và gửi lại sau, tin có thể đến hai lần.
- Giới hạn đồng thời không giúp né giới hạn 25 tin mỗi 5 phút của Teams: muốn nhanh hơn thì thêm bản flow (mục 2.7).

## 3. Lưu URL và secret

**URL của trigger là bí mật.** Ai có URL và secret là gửi được tin Teams tới bất kỳ ai trong công ty dưới danh nghĩa Flow bot của owner.

Chỉ lưu ở **một chỗ**: file `/etc/hr-bot.env` trên VPS (quyền `600`, như các biến khác trong [deploy.md](deploy.md)):

```bash
NOTIFY_FLOW_URLS=https://...bản 1...&sig=...,https://...bản 2...&sig=...
NOTIFY_FLOW_SECRET=<chuỗi ở mục 2.0>
```

`NOTIFY_FLOW_URLS` là URL của các bản flow, cách nhau bằng dấu phẩy, không có dấu cách.

- Không commit, không dán vào chat, email, ticket, log. Gửi bảng kết quả (mục 5) thì **không** kèm URL và secret.
- Bị lộ: đổi secret ở Condition (mục 2.2) và trong `/etc/hr-bot.env`, rồi khởi động lại service. Nếu lộ URL, tạo lại URL bằng cách tạo lại trigger (xóa trigger, thêm lại, lưu). **[cần kiểm]** Microsoft có hướng dẫn "Regenerate the SAS key used in HTTP trigger flows", owner xem cách đó có làm được trên tenant không.

## 4. Chạy thử

Chạy trên VPS (bash). Trên Windows dùng WSL hoặc Git Bash.

Nạp URL và secret vào biến của phiên shell, không để lại trong lịch sử lệnh (`read -s` không hiện chữ khi dán):

```bash
read -rs FLOW_URL      # dán URL rồi Enter
read -rs FLOW_SECRET   # dán secret rồi Enter
OWNER=owner@congty.com # email Microsoft 365 của owner, sửa lại
```

Hàm gửi thử, in mã trả về và thời gian flow trả lời:

```bash
send() {  # send <recipient> <secret> <tiêu đề>
  local now; now=$(date +%H:%M:%S)
  echo "Gửi lúc $now"
  curl -sS -X POST "$FLOW_URL" \
    -H 'Content-Type: application/json' \
    -H "X-HR-Secret: $2" \
    -w '\nHTTP %{http_code}, flow trả lời sau %{time_total}s\n' \
    --data @- <<EOF
{
  "key": "test-$(date +%s)",
  "recipient": "$1",
  "kind": "TEST",
  "card": {
    "type": "AdaptiveCard",
    "\$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
    "version": "1.4",
    "body": [
      { "type": "TextBlock", "text": "HR Bot: $3", "weight": "Bolder", "size": "Medium", "wrap": true },
      { "type": "TextBlock", "text": "Thẻ thử gửi lúc $now.", "wrap": true }
    ],
    "actions": [
      { "type": "Action.OpenUrl", "title": "Mở trang chấm công", "url": "https://example.com/" }
    ]
  }
}
EOF
}
```

Thẻ trên có cùng dạng với thẻ service sẽ gửi (`apps/api/src/notify/notification-card.ts`): tiêu đề, một dòng chữ, đúng một nút `Action.OpenUrl`.

### (a) Thẻ tới tài khoản owner

```bash
send "$OWNER" "$FLOW_SECRET" "Thử (a)"
```

Mong đợi:

- In ra `HTTP 200`, body `{"ok":true}`.
- Trong Teams của owner, chat với **Workflows** (Flow bot) có thẻ "HR Bot: Thử (a)" và nút "Mở trang chấm công"; bấm nút mở `https://example.com/`.

### (b) Recipient không tồn tại

```bash
send "khong-ton-tai-$(date +%s)@congty.com" "$FLOW_SECRET" "Thử (b)"
```

(Đổi `congty.com` thành domain thật của công ty.)

Mong đợi: `HTTP 502`, body dạng `{"error":"..."}`. Ghi lại nội dung `error` vào bảng. Nếu ra `200` thì flow nhận là đã gửi dù người nhận không có: báo lại. Nếu ra `502` mà không có body JSON thì kiểm lại Response 502 (mục 2.5 b).

### (c) Sai secret

```bash
send "$OWNER" "sai-secret" "Thử (c)"
```

Mong đợi: `HTTP 401`, và **không** có tin nào đến Teams.

Ra `202` ở bất kỳ lệnh nào: flow thiếu bước Response ở nhánh tương ứng, xem lại mục 2.

### (d) Độ trễ

Chạy lại (a) 3 lần, cách nhau khoảng 1 phút. Mỗi lần ghi:

- giờ gửi (dòng `Gửi lúc ...`),
- thời gian flow trả lời (`flow trả lời sau ...s`),
- giờ tin xuất hiện trong Teams (giờ trên tin nhắn, hoặc tự xem đồng hồ).

Service chờ flow tối đa **30 giây** mỗi lần gọi. "Flow trả lời sau" vượt 30 giây thì báo lại.

### (e) Tùy chọn: gửi dồn

Lúc 08:00 service gửi khoảng 120 thông báo cùng lúc. Tài liệu connector Teams ghi giới hạn các thao tác Flow bot là **25 lần mỗi 300 giây cho mỗi connection**, nên cần biết flow phản ứng thế nào khi vượt. Lệnh dưới gửi 30 thẻ liên tiếp tới chính owner (owner sẽ nhận tới 30 tin):

```bash
for i in $(seq 1 30); do send "$OWNER" "$FLOW_SECRET" "Dồn $i" | grep '^HTTP'; done
```

Mong đợi (sau khi có bước 429 ở mục 2.5): khoảng 23-25 lệnh đầu ra `200`, các lệnh sau ra `429` (không phải 502). Xem header `Retry-After` bằng cách thêm `-D -` vào lệnh `curl` trong hàm `send`. Ghi lại số lệnh 200, số lệnh 429, và số tin đến Teams.

Kết quả ngày 01/12 trên bản flow đầu: chưa có bước 429 thì 23 lệnh 200, 7 lệnh 502 với lỗi `Rate limit is exceeded. Try again in 16 seconds`; sau khi có bước 429 thì 25 lệnh 200, lệnh thứ 26 và 27 ra `429` với `Retry-After: 242` và `240`, body `{"error":"Teams rate limit"}`. Giới hạn là 25 tin trong cửa sổ trượt 5 phút.

### (f) Hai bản flow có giới hạn riêng không

Làm sau khi có bản thứ hai (mục 2.7), và **chờ 5 phút** sau bài (e) để giới hạn của bản 1 hết. Nạp URL bản 2 vào `FLOW_URL2` (`read -rs FLOW_URL2`), rồi gửi 20 tin qua bản 1 và 20 tin qua bản 2:

```bash
for i in $(seq 1 20); do send "$OWNER" "$FLOW_SECRET" "Bản 1 - $i" | grep '^HTTP'; done
FLOW_URL1=$FLOW_URL; FLOW_URL=$FLOW_URL2
for i in $(seq 1 20); do send "$OWNER" "$FLOW_SECRET" "Bản 2 - $i" | grep '^HTTP'; done
FLOW_URL=$FLOW_URL1
```

Mong đợi: cả 40 lệnh ra `200`. Nếu bản 2 ra `429` sớm (trước khoảng 25 tin cộng dồn của cả hai) thì giới hạn tính chung, nhân bản flow không tăng tốc độ: báo lại.

Xong thì đóng shell (hoặc `unset FLOW_URL FLOW_SECRET`).

## 5. Bảng kết quả gửi lại

Điền rồi gửi lại cho người build. **Không** kèm URL và secret.

| Mục | Kết quả |
| :--- | :--- |
| Câu hỏi 1 (DLP cho trigger HTTP "Anyone") | Được / Bị chặn |
| Câu hỏi 2 (app Workflows trong Teams) | Được / Bị chặn |
| Domain của URL trigger | `...environment.api.powerplatform.com` / khác: ... |
| Ô Adaptive Card dùng expression nào | `triggerBody()?['card']` / `string(triggerBody()?['card'])` |
| Retry policy của Post card đã đặt None | Có / Không tìm thấy |
| Số bản flow đã dựng (mục 2.7) | ... |
| Tên màn hình, tên ô khác với tài liệu | ... |

| Lệnh | Mã HTTP | Body | Tin đến Teams? | Ghi chú |
| :--- | :--- | :--- | :--- | :--- |
| (a) Thẻ tới owner | | | | Nút mở đúng link? |
| (b) Recipient không tồn tại | | | | Nội dung `error` |
| (c) Sai secret | | | | |
| (e) Gửi dồn 30 thẻ | Số lệnh 200: ... / 429: ... / mã khác: ... | | Số tin đến: ... | `Retry-After` = ... |
| (f) 20 tin mỗi bản, 2 bản | Bản 1: ... lệnh 200 / Bản 2: ... lệnh 200 | | | Connection bản 2 dùng tài khoản nào |

| Lần đo (d) | Giờ gửi | Flow trả lời sau (giây) | Giờ tin đến |
| :--- | :--- | :--- | :--- |
| 1 | | | |
| 2 | | | |
| 3 | | | |

## 6. Mã trả về mà service hiểu

| Mã | Ý nghĩa | Service làm gì |
| :--- | :--- | :--- |
| **200** | Teams đã nhận thẻ | Ghi `Đã gửi` |
| **202** | Flow thiếu bước Response, không biết thẻ đã đi chưa | Ghi `Lỗi` ngay, **không gửi lại** |
| **401** | Sai secret | Lỗi, thử lại theo lịch (sai secret thì cả 5 lần đều lỗi: sửa `NOTIFY_FLOW_SECRET`) |
| **429** | Teams hoặc Power Automate giới hạn tốc độ | Tạm dừng gọi **bản flow đó** tới mốc `Retry-After` (không có header thì 60 giây), gửi tin qua bản khác, không tính là một lần thử |
| **502** | Gửi thẻ vào Teams lỗi | Thử lại sau 2, 4, 8, 16 phút; hết 5 lần thì `Lỗi` |
| Mã khác, timeout 30 giây, lỗi mạng | | Thử lại như 502 |

Thông báo `Lỗi` hoặc `Chờ gửi` quá 15 phút hiện ở mục "Thông báo gửi lỗi" trong báo cáo ngày của Admin.

Service đã kiểm các mã này bằng test với máy chủ HTTP giả (`apps/api/src/notify/`, `apps/api/tests/uat/uat-17-magic-link.test.ts`): 200 ghi `Đã gửi`; flow chết thì thử đủ 5 lần ở các mốc 2, 4, 8, 16 phút rồi `Lỗi` và lên báo cáo ngày Admin; khởi động lại service vẫn gửi tiếp dòng `Chờ gửi`.

## 7. Kết quả chạy thử thật

Tổng hợp từ bảng mục 5 do owner gửi lại. Ô "Chưa có" là chưa nhận kết quả; điền khi có rồi cập nhật cấu hình nếu cần.

| Mục | Kết quả |
| :--- | :--- |
| DLP cho trigger HTTP "Anyone", app Workflows trong Teams | Chưa có (flow đã chạy được ngày 01/12 nên không bị chặn ở môi trường thử; chưa có xác nhận bằng văn bản của quản trị tenant) |
| (a) thẻ tới owner, (b) recipient không tồn tại, (c) sai secret | Chưa có |
| (d) độ trễ: flow trả lời sau / tin đến Teams sau | Chưa có |
| (e) gửi dồn 30 thẻ, một bản flow | 01/12: chưa có bước 429 thì 23 lệnh `200`, 7 lệnh `502` (`Rate limit is exceeded. Try again in 16 seconds`); có bước 429 thì 25 lệnh `200`, lệnh 26 và 27 ra `429` với `Retry-After` 242 và 240 giây. Giới hạn: **25 tin trong cửa sổ trượt 5 phút mỗi connection** |
| (f) hai bản flow có giới hạn riêng không | Chưa có. Chưa có kết quả này thì chưa biết thêm bản flow có tăng tốc độ không |
| Số bản flow đã dựng (`NOTIFY_FLOW_URLS`) | Chưa có. Cần khoảng 5 bản để ~120 thông báo lúc 08:00 đi hết trong ~5 phút; 1 bản mất ~24 phút |
| Concurrency control của trigger (mục 2.8) | Chưa có |
| Tên màn hình, tên ô khác tài liệu (các chỗ **[cần kiểm]**) | Chưa có |

Hành vi khi bị giới hạn tốc độ (theo (e) và code): flow trả `429` kèm `Retry-After`, service ngừng gọi riêng bản đó tới hết thời gian chờ, gửi tin qua bản khác ngay trong lượt, không tính là một lần thử. Mọi bản đều bị tạm dừng thì lượt gửi dừng, các tin còn `Chờ gửi` và đi tiếp khi một bản hết tạm dừng.
