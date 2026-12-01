import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState } from '@/components/ui/states';

/** 404 dùng chung cho mọi route: đường dẫn lạ và tham số sai (ngày, mã đơn, loại giải trình). Câu chính là câu của SSR. */
export function NotFoundPage() {
  return (
    <section>
      <PageHeader title="Không tìm thấy" />
      <ErrorState
        title="Không tìm thấy trang."
        className="max-w-xl"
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
