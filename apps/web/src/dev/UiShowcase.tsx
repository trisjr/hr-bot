import { useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { DataTable } from "@/components/ui/data-table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { ChoiceRow, FormField } from "@/components/FormField"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { PageHeader } from "@/components/ui/page-header"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states"
import { Textarea } from "@/components/ui/textarea"

/**
 * Trang xem thử các thành phần, chỉ chạy ở dev (`/ui-showcase.html`), không vào bản build.
 * Dùng để nhìn bằng mắt ở 375px và 1280px, sáng và tối.
 */
export function UiShowcase() {
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState("one")
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Hôm nay"
        description="Thứ Hai, 30/11/2026"
        actions={
          <Button variant="secondary" size="sm">
            Báo cáo hôm qua
          </Button>
        }
      />

      <section className="flex flex-col gap-4" aria-label="Thẻ chấm công">
        <Card tone="primary">
          <CardHeader>
            <CardTitle>Check-in sáng</CardTitle>
            <CardDescription>Ngày 30/11/2026</CardDescription>
          </CardHeader>
          <CardContent>
            <p>Bấm để ghi giờ vào ca.</p>
          </CardContent>
          <CardFooter>
            <Button
              size="punch"
              loading={loading}
              onClick={() => {
                setLoading(true)
                setTimeout(() => setLoading(false), 1500)
              }}
            >
              Check-in
            </Button>
          </CardFooter>
        </Card>

        <Card tone="success">
          <CardHeader>
            <CardTitle>Check-in chiều</CardTitle>
            <CardDescription>Đã ghi nhận</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-display text-time font-bold tracking-tight tabular-nums [font-stretch:80%]">
              <time>13:42</time>
            </p>
            <Alert variant="warning" role="status">
              <AlertDescription>Bạn vào muộn 12 phút. Nhập lý do để gửi Admin xin ân hạn (có thể để trống).</AlertDescription>
            </Alert>
            <FormField label="Lý do đi muộn">
              <Textarea placeholder="Lý do đi muộn" />
            </FormField>
          </CardContent>
          <CardFooter>
            <Button variant="secondary">Gửi lý do</Button>
            <Button variant="secondary">Tan ca sớm</Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Check-out chiều</CardTitle>
            <CardDescription>Mở lúc 17:30</CardDescription>
          </CardHeader>
        </Card>

        <Card tone="destructive">
          <CardHeader>
            <CardTitle>Check-out sáng</CardTitle>
            <CardDescription>Ngày 30/11/2026</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-semibold text-destructive">Đã hết hạn, vui lòng giải trình</p>
            <p>Đã check-out lúc 12:03</p>
          </CardContent>
        </Card>
      </section>

      <section className="flex flex-col gap-3" aria-label="Nút">
        <h2>Nút</h2>
        <div className="flex flex-wrap gap-3">
          <Button>Duyệt</Button>
          <Button variant="secondary">Kiểm tra lại</Button>
          <Button variant="destructive">Từ chối</Button>
          <Button variant="ghost">Bỏ qua</Button>
          <Button disabled>Duyệt</Button>
          <Button size="sm">Nhỏ</Button>
          <Button loading>Đang gửi</Button>
        </div>
        <Button size="punch" variant="secondary">
          Xác nhận check-out
        </Button>
        <Button size="punch" variant="destructive">
          Quên bấm
        </Button>
        <Button size="punch" disabled>
          Check-in
        </Button>
        <div className="flex flex-wrap gap-2">
          <Badge>Đang chờ</Badge>
          <Badge variant="success">Đã duyệt</Badge>
          <Badge variant="warning">Muộn 12 phút</Badge>
          <Badge variant="destructive">Từ chối</Badge>
          <Badge variant="info">Báo trước</Badge>
          <Badge variant="secondary">Mở lúc 12:00</Badge>
        </div>
      </section>

      <section aria-label="Biểu mẫu">
        <Card>
          <CardHeader>
            <CardTitle>Chấm hộ</CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <RadioGroup value={mode} onValueChange={setMode} aria-label="Phạm vi áp dụng">
              <ChoiceRow label="1 nhân viên (ghi đè mốc đã có)">
                <RadioGroupItem value="one" />
              </ChoiceRow>
              <ChoiceRow label="Toàn bộ công ty (chỉ điền mốc còn trống)">
                <RadioGroupItem value="all" />
              </ChoiceRow>
            </RadioGroup>
            <FormField label="Nhân viên" hint="Bỏ trống khi chọn toàn bộ công ty">
              <NativeSelect>
                <NativeSelectOption value="">Chọn nhân viên</NativeSelectOption>
                <NativeSelectOption value="E1">E001 - Nguyễn Văn Ánh (Kỹ thuật)</NativeSelectOption>
              </NativeSelect>
            </FormField>
            <FormField label="Giờ ghi nhận" error="Chọn giờ không muộn hơn hiện tại">
              <Input type="time" defaultValue="08:12" />
            </FormField>
          </CardContent>
          <CardFooter>
            <Button>Chấm hộ</Button>
          </CardFooter>
        </Card>
      </section>

      <section className="flex flex-col gap-4" aria-label="Bảng">
        <h2>Bảng</h2>
        <DataTable
          caption="Đơn chờ duyệt"
          stack
          columns={["Người nộp", "Loại đơn", "Ngày", "Ca", ""]}
          rows={[
            ["Nguyễn Văn Ánh", "Giải trình thiếu mốc", "27/11/2026", "Sáng", <a href="#x">Xem</a>],
            ["Trần Thị Thu Hương", "Xin ân hạn đi muộn", "28/11/2026", "Chiều", <a href="#x">Xem</a>],
          ]}
        />
        <DataTable
          caption="Chỉ số tuần"
          rowHeader
          columns={["Chỉ số", "Giá trị"]}
          rows={[
            ["Attendance", "96,4%"],
            ["On-time", "91,0%"],
          ]}
        />
        <DataTable
          caption="Điểm nóng"
          columns={["Unit", "Người", "Vi phạm lặp lại", "Số lần muộn", "Số ngày thiếu mốc", "Ghi chú"]}
          rows={[["Kỹ thuật", "Lê Quang Đạt", "3", "5", "2", "Đã nhắc nhở qua Teams ngày 25/11"]]}
        />
      </section>

      <section className="flex flex-col gap-4" aria-label="Trạng thái">
        <h2>Trạng thái</h2>
        <EmptyState title="Không có đơn chờ bạn duyệt">Đơn mới sẽ hiện ở đây khi có người nộp.</EmptyState>
        <ErrorState onRetry={() => undefined}>Máy chủ không trả lời. Kiểm tra mạng rồi thử lại.</ErrorState>
        <LoadingState variant="punch" />
        <LoadingState variant="text" />
        <Alert variant="destructive">
          <AlertTitle>Chưa cập nhật được bản ghi</AlertTitle>
          <AlertDescription>Bấm lại để thử.</AlertDescription>
        </Alert>
        <Alert variant="info" role="status">
          <AlertDescription>Chưa nhận ra bạn, liên hệ HR.</AlertDescription>
        </Alert>
      </section>

      <Dialog>
        <DialogTrigger asChild>
          <Button variant="destructive">Từ chối đơn</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Từ chối đơn</DialogTitle>
            <DialogDescription>Ghi chú sẽ gửi cho người nộp (không bắt buộc).</DialogDescription>
          </DialogHeader>
          <FormField label="Ghi chú khi từ chối">
            <Textarea />
          </FormField>
          <DialogFooter>
            <Button variant="destructive">Từ chối</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
