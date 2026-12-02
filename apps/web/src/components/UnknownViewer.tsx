import { UserXIcon } from 'lucide-react';

import { EmptyState } from '@/components/ui/states';

/** Người xem chưa có hồ sơ nhân sự: dùng chung cho Hôm nay, Giải trình, Duyệt đơn. */
export function UnknownViewer() {
  return (
    <EmptyState
      title="Account not recognized. Please contact HR."
      icon={<UserXIcon className="size-5" aria-hidden="true" />}
      className="max-w-xl"
    >
      Your account is not linked to an employee profile in the system yet. Please contact HR to check and activate your
      account.
    </EmptyState>
  );
}
