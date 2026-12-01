import type { MeDto } from '@hr-bot/contract';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { ErrorState, LoadingState } from './components/ui/states';

const MeContext = createContext<MeDto | null>(null);

/** Màn đang tải hoặc lỗi nằm ngoài khung (chưa có người xem), nên tự giữ bề rộng đọc được. */
function Bare({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-xl p-4 pt-8">{children}</div>;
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
      <Bare>
        <ErrorState title="Không tải được phiên làm việc" onRetry={retry}>
          {error}
        </ErrorState>
      </Bare>
    );
  }
  if (me === null) {
    return (
      <Bare>
        <LoadingState />
      </Bare>
    );
  }
  return <MeContext value={me}>{children}</MeContext>;
}

export function useMe(): MeDto {
  const me = useContext(MeContext);
  if (me === null) throw new Error('useMe phải nằm trong SessionProvider');
  return me;
}
