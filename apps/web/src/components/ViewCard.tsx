import type { ActionResultDto, ViewDto } from '@hr-bot/contract';
import { useState } from 'react';

import { api } from '@/api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ExplanationCard } from './view-cards/ExplanationCard';
import { CheckInCard, CheckOutCard } from './view-cards/PunchCards';
import type { Act } from './view-cards/shared';

export { punchTitle } from './view-cards/PunchCards';

export interface ViewCardProps {
  view: ViewDto;
  /**
   * Trang hiện tại, giữ cho khớp hợp đồng với SSR (form SSR gửi kèm `returnTo`).
   * SPA không chuyển trang sau khi gửi nên chưa dùng tới.
   */
  returnTo: string;
  /** Gọi sau mỗi lượt gửi thành công (kết quả `view` hoặc `message`). */
  onResult: (result: ActionResultDto) => void;
  /**
   * Gọi khi lượt gửi báo lỗi. Server có thể đã ghi một phần trước khi lỗi (ví dụ mốc check-in đã ghi
   * rồi bước sau ném lỗi), nên trang cần tải lại; alert lỗi vẫn giữ trên thẻ.
   */
  onError?: () => void;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Dựng một `ViewDto`. Form gửi `POST /api/actions` rồi thay thẻ bằng `view` trả về (hoặc hiện `message`),
 * không tải lại trang. Khi `view` từ ngoài đổi (trang tải lại dữ liệu), bản mới là bản đúng và thay kết quả đã giữ.
 */
export function ViewCard({ view, onResult, onError }: ViewCardProps) {
  const [kept, setKept] = useState<{ from: ViewDto; view: ViewDto } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const shown = kept !== null && kept.from === view ? kept.view : view;

  const act: Act = {
    busy,
    run: (key, fields) => {
      if (busy !== null) return;
      setBusy(key);
      setError(null);
      setMessage(null);
      api.post<ActionResultDto>('/api/actions', fields).then(
        (result) => {
          setBusy(null);
          if (result.kind === 'view') setKept({ from: view, view: result.view });
          else setMessage(result.text);
          onResult(result);
        },
        (e: unknown) => {
          setBusy(null);
          setError(errorText(e));
          onError?.();
        },
      );
    },
  };

  return (
    <div className="flex flex-col gap-2">
      <Body view={shown} act={act} />
      {message !== null && (
        <Alert variant="info" role="status">
          <AlertDescription>
            <p>{message}</p>
          </AlertDescription>
        </Alert>
      )}
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription>
            <p>{error}</p>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function Body({ view, act }: { view: ViewDto; act: Act }) {
  switch (view.kind) {
    case 'checkIn':
      return <CheckInCard view={view.view} act={act} />;
    case 'checkOut':
      return <CheckOutCard view={view.view} act={act} />;
    case 'explanation':
      return <ExplanationCard view={view.view} act={act} />;
    case 'notice':
      return (
        <Card>
          <CardHeader>
            <CardTitle>{view.title}</CardTitle>
          </CardHeader>
          <CardContent>
            {view.lines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </CardContent>
        </Card>
      );
    case 'exportReady':
      return (
        <Card tone="success">
          <CardContent>
            <p>
              <a href={view.url} className="font-semibold text-primary underline underline-offset-4">
                Mở file bảng công tháng {view.month}
              </a>
            </p>
          </CardContent>
        </Card>
      );
    case 'otPunch':
      return (
        <Card>
          <CardContent>
            <p>Màn này chưa có trên site.</p>
          </CardContent>
        </Card>
      );
    case 'approval':
      // Thẻ duyệt đơn làm ở Task 7c.
      return (
        <Card>
          <CardContent>
            <p>Màn duyệt đơn chưa có trong bản này.</p>
          </CardContent>
        </Card>
      );
  }
}
