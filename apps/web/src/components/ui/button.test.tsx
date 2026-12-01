import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Button } from './button';

test('nút chấm công cao 64px, mặc định type=button', () => {
  render(<Button size="punch">Check-in</Button>);
  const button = screen.getByRole('button', { name: 'Check-in' });
  expect(button).toHaveClass('h-16', 'w-full');
  expect(button).toHaveAttribute('type', 'button');
});

test('mọi cỡ nút cao tối thiểu 44px', () => {
  for (const size of ['default', 'sm', 'lg', 'punch'] as const) {
    const { unmount } = render(<Button size={size}>x</Button>);
    expect(screen.getByRole('button').className).toMatch(/\bh-(11|12|14|16)\b/);
    unmount();
  }
});

test('đang gửi: khóa nút, aria-busy, không gọi onClick lần nữa', () => {
  const onClick = vi.fn();
  render(
    <Button loading onClick={onClick}>
      Check-in
    </Button>,
  );
  const button = screen.getByRole('button', { name: 'Check-in' });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('aria-busy', 'true');
  fireEvent.click(button);
  expect(onClick).not.toHaveBeenCalled();
});

test('disabled không nhận click', () => {
  const onClick = vi.fn();
  render(
    <Button disabled onClick={onClick}>
      Duyệt
    </Button>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Duyệt' }));
  expect(onClick).not.toHaveBeenCalled();
});
