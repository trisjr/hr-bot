import { Navigate, useParams } from 'react-router';
import { PageHeader } from '@/components/ui/page-header';
import { todayVn } from '@/lib/format';

/** Trang giữ chỗ: nội dung thật làm ở các task sau (Hôm nay, Giải trình, 404 đã có trong `pages/`). */
function Placeholder({ title }: { title: string }) {
  const params = useParams();
  return (
    <section>
      <PageHeader title={title} />
      {Object.keys(params).length > 0 && <pre>{JSON.stringify(params)}</pre>}
    </section>
  );
}

export const ExplanationPage = () => <Placeholder title="Giải trình" />;
export const ApprovalsPage = () => <Placeholder title="Duyệt đơn" />;
export const ApprovalPage = () => <Placeholder title="Chi tiết đơn" />;
export const ProxyPunchPage = () => <Placeholder title="Chấm hộ" />;
export const ExportPage = () => <Placeholder title="Xuất công" />;
export const DayReportPage = () => <Placeholder title="Báo cáo ngày" />;
export const WeekReportPage = () => <Placeholder title="Báo cáo tuần" />;

/** Tạm thời: chuyển `/bao-cao` về báo cáo ngày hôm nay; hành vi thật làm ở task sau. */
export const ReportRedirect = () => <Navigate to={`/bao-cao/ngay/${todayVn()}`} replace />;
