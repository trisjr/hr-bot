import { EmptyState } from '@/components/ui/states';

/** Người xem không có hồ sơ nhân viên: dùng chung cho Hôm nay, Giải trình, Duyệt. */
export function UnknownViewer() {
  return <EmptyState title="Chưa nhận ra bạn, liên hệ HR." />;
}
