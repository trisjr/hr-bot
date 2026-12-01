import { ErrorState } from '@/components/ui/states';

/** 403: không có quyền dùng trang; `message` là câu server trả (ví dụ "Chỉ Admin dùng được trang này."). Không có Thử lại vì thử lại không đổi quyền. */
export function ForbiddenState({ message }: { message: string }) {
  return <ErrorState title="Không có quyền truy cập">{message}</ErrorState>;
}
