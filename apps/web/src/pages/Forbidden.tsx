import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState } from '@/components/ui/states';

/** Câu 403 của các trang admin (khớp `ADMIN_ONLY` của API, nơi trả 403 cho `/api/admin/*`). */
export const ADMIN_ONLY = 'Chỉ Admin dùng được trang này.';

/**
 * 403 dùng chung cho mọi trang: `message` là câu server trả (hoặc `ADMIN_ONLY` khi FE chặn sớm theo vai).
 * Không có Thử lại vì thử lại không đổi quyền; lối ra là về trang Hôm nay.
 */
export function Forbidden({ message }: { message: string }) {
  return (
    <section>
      <PageHeader title="Không có quyền" />
      <ErrorState
        title={message}
        className="max-w-xl"
        action={
          <Button asChild>
            <Link to="/">Về trang Hôm nay</Link>
          </Button>
        }
      />
    </section>
  );
}
