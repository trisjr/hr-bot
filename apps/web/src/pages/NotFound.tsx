import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState } from '@/components/ui/states';

/** 404 dùng chung (đường dẫn lạ, tham số sai). Task 7d hoàn thiện cùng `Forbidden`. */
export function NotFoundPage() {
  return (
    <section>
      <PageHeader title="Không tìm thấy trang" />
      <ErrorState
        title="Trang này không có"
        action={
          <Button asChild>
            <Link to="/">Về trang Hôm nay</Link>
          </Button>
        }
      >
        Đường dẫn có thể đã sai hoặc đơn không còn nữa.
      </ErrorState>
    </section>
  );
}
