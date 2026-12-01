import { useState } from 'react';

import { ChoiceRow, FormField } from '@/components/FormField';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';

/**
 * Trang xem thử các thành phần Enterprise Design System (chỉ chạy ở dev `/ui-showcase.html`).
 */
export function UiShowcase() {
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState('one');

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
      <PageHeader
        title="HR Portal UI Kit"
        badge={<Badge variant="primary">Enterprise</Badge>}
        description="Thứ Ba, 01/12/2026"
        actions={
          <Button variant="outline" size="sm">
            Báo cáo hôm qua
          </Button>
        }
      />

      <section className="flex flex-col gap-3" aria-label="Nút và nhãn">
        <h2 className="text-base font-semibold">Buttons & Badges</h2>
        <div className="flex flex-wrap gap-2.5">
          <Button>Duyệt</Button>
          <Button variant="outline">Kiểm tra lại</Button>
          <Button variant="secondary">Thứ cấp</Button>
          <Button variant="destructive">Từ chối</Button>
          <Button variant="ghost">Bỏ qua</Button>
          <Button disabled>Khóa</Button>
          <Button
            size="lg"
            loading={loading}
            onClick={() => {
              setLoading(true);
              setTimeout(() => setLoading(false), 1200);
            }}
          >
            Check-in
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="primary">Đang mở</Badge>
          <Badge variant="success">Đã duyệt</Badge>
          <Badge variant="warning">Muộn 12 phút</Badge>
          <Badge variant="destructive">Từ chối</Badge>
          <Badge variant="info">Thiếu logwork</Badge>
          <Badge variant="outline">Chưa mở</Badge>
        </div>
      </section>

      <section aria-label="Biểu mẫu">
        <Card className="py-5">
          <CardHeader className="px-5">
            <CardTitle>Biểu mẫu chấm hộ</CardTitle>
            <CardDescription>Kiểm thử trạng thái lựa chọn và báo lỗi</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 px-5">
            <RadioGroup value={mode} onValueChange={setMode} aria-label="Phạm vi áp dụng" className="grid gap-2.5 sm:grid-cols-2">
              <ChoiceRow label="1 nhân viên (ghi đè mốc đã có)" selected={mode === 'one'}>
                <RadioGroupItem value="one" />
              </ChoiceRow>
              <ChoiceRow label="Toàn bộ công ty (chỉ điền mốc còn trống)" selected={mode === 'all'}>
                <RadioGroupItem value="all" />
              </ChoiceRow>
            </RadioGroup>
            <FormField label="Giờ ghi nhận" required error="Chọn giờ không muộn hơn hiện tại">
              <Input type="time" defaultValue="08:12" />
            </FormField>
          </CardContent>
          <CardFooter className="px-5">
            <Button>Chấm hộ</Button>
          </CardFooter>
        </Card>
      </section>

      <section className="flex flex-col gap-4" aria-label="Bảng">
        <h2 className="text-base font-semibold">Data Tables</h2>
        <DataTable
          caption="Đơn chờ duyệt"
          stack
          columns={['Người nộp', 'Loại đơn', 'Ngày', 'Ca', '']}
          rows={[
            ['Nguyễn Văn Ánh', <Badge key="b1" variant="destructive">Thiếu mốc</Badge>, '27/11/2026', 'Sáng', <a key="a1" href="#x">Xem</a>],
            ['Trần Thị Thu Hương', <Badge key="b2" variant="warning">Ân hạn đi muộn</Badge>, '28/11/2026', 'Chiều', <a key="a2" href="#x">Xem</a>],
          ]}
        />
      </section>

      <section className="flex flex-col gap-4" aria-label="Trạng thái">
        <h2 className="text-base font-semibold">States & Alerts</h2>
        <EmptyState title="Không có đơn chờ bạn duyệt">Đơn mới sẽ hiện ở đây khi có người nộp.</EmptyState>
        <ErrorState onRetry={() => undefined}>Máy chủ không trả lời. Kiểm tra mạng rồi thử lại.</ErrorState>
        <LoadingState variant="report" />
        <Alert variant="destructive">
          <AlertTitle>Chưa cập nhật được bản ghi</AlertTitle>
          <AlertDescription>Bấm lại để thử.</AlertDescription>
        </Alert>
      </section>

      <Dialog>
        <DialogTrigger asChild>
          <Button variant="destructive">Mở hộp xác nhận từ chối</Button>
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
            <Button variant="destructive">Xác nhận từ chối</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
