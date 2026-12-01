import { UserXIcon } from 'lucide-react';

import { EmptyState } from '@/components/ui/states';

/** Người xem chưa có hồ sơ nhân sự: dùng chung cho Hôm nay, Giải trình, Duyệt đơn. */
export function UnknownViewer() {
  return (
    <EmptyState
      title="Chưa nhận ra bạn, liên hệ HR."
      icon={<UserXIcon className="size-5" aria-hidden="true" />}
      className="max-w-xl"
    >
      Tài khoản đăng nhập của bạn chưa được liên kết với hồ sơ nhân viên trong hệ thống. Vui lòng liên hệ bộ phận Nhân sự
      (HR) để kiểm tra và kích hoạt.
    </EmptyState>
  );
}
