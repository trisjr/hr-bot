import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/index.css';

// Chỉ dev: `/?theme=light|dark` (do /dev-login chuyển tiếp) ghi lựa chọn theme để chụp màn hình đủ hai theme.
if (import.meta.env.DEV) {
  const theme = new URLSearchParams(window.location.search).get('theme');
  if (theme === 'light' || theme === 'dark') window.localStorage.setItem('color-scheme', theme);
}

const root = document.getElementById('root');
if (root === null) throw new Error('Thiếu #root trong index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
