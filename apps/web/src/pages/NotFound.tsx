import { ArrowLeftIcon, FileQuestionIcon } from 'lucide-react';
import { Link } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState } from '@/components/ui/states';

/** 404 dùng chung cho mọi route không khớp hoặc tham số sai (ngày, mã đơn, loại giải trình). */
export function NotFoundPage() {
  return (
    <section>
      <PageHeader title="Không tìm thấy" badge={<Badge variant="secondary">404</Badge>} />
      <ErrorState
        title="Không tìm thấy trang."
        icon={<FileQuestionIcon className="size-5" aria-hidden="true" />}
        className="max-w-xl"
        action={
          <Button asChild>
            <Link to="/">
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              Về trang Hôm nay
            </Link>
          </Button>
        }
      >
        Đường dẫn có thể đã sai, hết hiệu lực hoặc bản ghi không còn tồn tại trong hệ thống.
      </ErrorState>
    </section>
  );
}
