import type { MeDto } from '@hr-bot/contract';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { ErrorState, LoadingState } from './components/ui/states';

const MeContext = createContext<MeDto | null>(null);

/** Màn hình lỗi trước khi vào AppShell: tự căn giữa trên nền ứng dụng. */
function BareError({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center bg-background p-4">{children}</div>;
}

/** Nạp `/api/me` một lần khi khởi động; chưa đăng nhập thì `api` đã chuyển sang trang login. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    api.get<MeDto>('/api/me').then(setMe, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [attempt]);

  if (error !== null) {
    const retry = () => {
      setError(null);
      setAttempt((n) => n + 1);
    };
    return (
      <BareError>
        <ErrorState title="Không tải được phiên làm việc" onRetry={retry} className="w-full max-w-lg">
          {error}
        </ErrorState>
      </BareError>
    );
  }
  if (me === null) {
    return <LoadingState variant="session" />;
  }
  return <MeContext value={me}>{children}</MeContext>;
}

export function useMe(): MeDto {
  const me = useContext(MeContext);
  if (me === null) throw new Error('useMe phải nằm trong SessionProvider');
  return me;
}
