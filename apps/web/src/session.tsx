import type { MeDto } from '@hr-bot/contract';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

const MeContext = createContext<MeDto | null>(null);

/** Nạp `/api/me` một lần khi khởi động; chưa đăng nhập thì `api` đã chuyển sang trang login. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<MeDto>('/api/me').then(setMe, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (error !== null) return <p role="alert">Không tải được phiên làm việc: {error}</p>;
  if (me === null) return <p>Đang tải…</p>;
  return <MeContext value={me}>{children}</MeContext>;
}

export function useMe(): MeDto {
  const me = useContext(MeContext);
  if (me === null) throw new Error('useMe phải nằm trong SessionProvider');
  return me;
}
