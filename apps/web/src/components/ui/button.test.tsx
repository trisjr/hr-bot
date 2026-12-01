import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Button } from './button';

test('nút cỡ xl nổi bật cho thao tác chấm công, mặc định type=button', () => {
  render(<Button size="xl">Check-in</Button>);
  const button = screen.getByRole('button', { name: 'Check-in' });
  expect(button).toHaveClass('h-12');
  expect(button).toHaveAttribute('type', 'button');
});

test('các cỡ nút chuẩn Enterprise có chiều cao tương ứng', () => {
  const expected: Record<'xs' | 'sm' | 'default' | 'lg' | 'xl', string> = {
    xs: 'h-7',
    sm: 'h-8',
    default: 'h-9',
    lg: 'h-11',
    xl: 'h-12',
  };
  for (const [size, cls] of Object.entries(expected)) {
    const { unmount } = render(<Button size={size as keyof typeof expected}>x</Button>);
    expect(screen.getByRole('button')).toHaveClass(cls);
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
