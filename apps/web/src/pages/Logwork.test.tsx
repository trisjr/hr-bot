import type { ActionResultDto, LogworkMonthDto, LogworkPersonDto, MeDto } from '@hr-portal/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const MONTH = '2026-12';
const PAGE = `GET /api/logwork/${MONTH}`;
const DEC_9 = 'Wednesday, 09/12/2026';
const DEC_8 = 'Tuesday, 08/12/2026';
const DEC_7 = 'Monday, 07/12/2026';

const month = (over: Partial<LogworkMonthDto> = {}): LogworkMonthDto => ({
  month: MONTH,
  person: { personnelId: 'P1', fullName: 'Nguyễn Văn A' },
  required: true,
  closesAt: '2027-01-01T03:30:00.000Z',
  closed: false,
  categories: ['Dev', 'Review'],
  days: [
    { date: '2026-12-09', onLeave: false, entries: [] },
    {
      date: '2026-12-08',
      onLeave: false,
      entries: [
        {
          lineId: 'L1',
          addedAt: '2026-12-08T02:10:00.000Z',
          category: 'Dev',
          content: 'Build the logwork page',
          links: ['https://github.com/tenomad/hr-portal/pull/1118'],
        },
        {
          lineId: 'L2',
          addedAt: '2026-12-10T01:30:00.000Z',
          category: 'Review',
          content: 'Review the export PR',
          links: ['https://docs.example.com/specs/logwork/v2/final-design-notes'],
        },
      ],
    },
    { date: '2026-12-07', onLeave: true, entries: [] },
  ],
  ...over,
});

/** Server trả màn Check-out của ngày vừa ghi; trang Logwork bỏ qua và tải lại tháng. */
const saved: ActionResultDto = {
  kind: 'view',
  view: {
    kind: 'checkOut',
    view: { personnelId: 'P1', workDate: '2026-12-07', shift: 'Chiều', logworkEditor: null, state: { kind: 'open' } },
  },
};

function setup(body: LogworkMonthDto = month(), extra: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({ 'GET /api/me': () => json(memberMe), [PAGE]: () => json(body), ...extra });
}

const day = (name: string) => screen.getByRole('region', { name });

test('liệt kê các ngày mới nhất trước: ngày có dòng, ngày chưa có logwork và ngày nghỉ phép', async () => {
  setup();
  renderRoute(`/logwork/${MONTH}`);
  await screen.findByRole('region', { name: DEC_9 });
  expect(within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([DEC_9, DEC_8, DEC_7]);

  const lines = within(day(DEC_8)).getByRole('list', { name: 'Logwork on 08/12/2026' });
  expect(within(lines).getByText('Build the logwork page')).toBeInTheDocument();
  expect(within(lines).getByText('Review the export PR')).toBeInTheDocument();
  expect(within(day(DEC_8)).getByText('2 lines')).toBeInTheDocument();
  expect(within(day(DEC_8)).getAllByRole('button', { name: 'Edit line' })).toHaveLength(2);
  expect(within(day(DEC_8)).getAllByRole('button', { name: 'Delete line' })).toHaveLength(2);

  expect(within(day(DEC_9)).getByText('No logwork')).toBeInTheDocument();
  expect(within(day(DEC_7)).getByText('On leave')).toBeInTheDocument();
  for (const name of [DEC_9, DEC_8, DEC_7]) expect(within(day(name)).getByRole('button', { name: 'Add line' })).toBeEnabled();

  const index = screen.getByRole('navigation', { name: 'Days of December 2026' });
  expect(within(index).getByRole('link', { name: `${DEC_9}: no logwork` })).toHaveAttribute('href', '#day-2026-12-09');
  expect(within(index).getByRole('link', { name: `${DEC_8}: 2 lines` })).toHaveAttribute('href', '#day-2026-12-08');
  expect(within(index).getByRole('link', { name: `${DEC_7}: on leave` })).toHaveAttribute('href', '#day-2026-12-07');
});

test('tháng đã chốt: chỉ xem, không có nút thêm, sửa, xóa', async () => {
  setup(month({ closed: true }));
  renderRoute(`/logwork/${MONTH}`);
  await screen.findByRole('region', { name: DEC_8 });
  expect(screen.getByText('This month closed on 01/01/2027 10:30. Logwork can no longer be changed.')).toBeInTheDocument();
  expect(within(day(DEC_8)).getByText('Build the logwork page')).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  for (const name of ['Add line', 'Edit line', 'Delete line']) expect(main.queryByRole('button', { name })).not.toBeInTheDocument();
});

test('thêm dòng cho một ngày: gửi addLogwork với ngày đó rồi tải lại tháng', async () => {
  const mock = setup(month(), { 'POST /api/actions': () => json(saved) });
  renderRoute(`/logwork/${MONTH}`);
  fireEvent.click(within(await screen.findByRole('region', { name: DEC_7 })).getByRole('button', { name: 'Add line' }));
  const form = within(day(DEC_7)).getByRole('form', { name: 'Add logwork' });
  fireEvent.keyDown(within(form).getByRole('combobox', { name: 'Category' }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'Review' }));
  fireEvent.change(within(form).getByRole('textbox', { name: 'Content' }), { target: { value: '  Review the leave flow  ' } });
  fireEvent.change(within(form).getByRole('textbox', { name: 'Links' }), {
    target: { value: ' https://github.com/tenomad/hr-portal/pull/7 \n\nhttps://docs.example.com/a\n' },
  });
  fireEvent.click(within(form).getByRole('button', { name: 'Add line' }));
  await waitFor(() => expect(callsTo(mock, PAGE)).toHaveLength(2));
  const posts = callsTo(mock, 'POST /api/actions');
  expect(posts).toHaveLength(1);
  expect(bodyOf(posts[0] as never)).toEqual({
    verb: 'addLogwork',
    personnelId: 'P1',
    workDate: '2026-12-07',
    category: 'Review',
    content: 'Review the leave flow',
    links: 'https://github.com/tenomad/hr-portal/pull/7\nhttps://docs.example.com/a',
  });
});

test('mỗi dòng hiện giờ thêm (dòng ghi bù kèm ngày) và link rút gọn: PR GitHub thành PR #n (#70)', async () => {
  setup();
  renderRoute(`/logwork/${MONTH}`);
  const lines = within(await screen.findByRole('list', { name: 'Logwork on 08/12/2026' })).getAllByRole('listitem');
  const [first, second] = lines.map((l) => within(l));
  expect(first!.getByText('09:10')).toBeInTheDocument();
  expect(first!.getByRole('link', { name: 'PR #1118' })).toHaveAttribute('href', 'https://github.com/tenomad/hr-portal/pull/1118');
  expect(second!.getByText('10/12 08:30')).toBeInTheDocument();
  expect(second!.getByRole('link', { name: 'docs.example.com/…/final-design-notes' })).toHaveAttribute(
    'href',
    'https://docs.example.com/specs/logwork/v2/final-design-notes',
  );
});

test('form thêm dòng không có trạng thái, không có gợi ý (#70)', async () => {
  setup();
  renderRoute(`/logwork/${MONTH}`);
  fireEvent.click(within(await screen.findByRole('region', { name: DEC_9 })).getByRole('button', { name: 'Add line' }));
  const form = within(within(day(DEC_9)).getByRole('form', { name: 'Add logwork' }));
  expect(form.queryByRole('radio')).not.toBeInTheDocument();
  expect(form.queryByRole('list')).not.toBeInTheDocument();
  expect(within(day(DEC_8)).queryByText(/In progress|Done/)).not.toBeInTheDocument();
});

test('link không phải http(s): form báo lỗi, không gửi được (#70)', async () => {
  setup();
  renderRoute(`/logwork/${MONTH}`);
  fireEvent.click(within(await screen.findByRole('region', { name: DEC_9 })).getByRole('button', { name: 'Add line' }));
  const form = within(within(day(DEC_9)).getByRole('form', { name: 'Add logwork' }));
  fireEvent.keyDown(form.getByRole('combobox', { name: 'Category' }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'Dev' }));
  fireEvent.change(form.getByRole('textbox', { name: 'Content' }), { target: { value: 'Ship it' } });
  fireEvent.change(form.getByRole('textbox', { name: 'Links' }), { target: { value: 'ftp://example.com/a' } });
  expect(form.getByText('Only http(s) links are accepted.')).toBeInTheDocument();
  expect(form.getByRole('button', { name: 'Add line' })).toBeDisabled();
});

test('server từ chối (tháng vừa chốt): thông báo hiện ở ngày vừa ghi, bản nháp còn nguyên', async () => {
  const text = 'This month is closed. Logwork can no longer be changed.';
  setup(month(), { 'POST /api/actions': () => json({ kind: 'message', text } satisfies ActionResultDto) });
  renderRoute(`/logwork/${MONTH}`);
  fireEvent.click(within(await screen.findByRole('region', { name: DEC_9 })).getByRole('button', { name: 'Add line' }));
  const form = within(day(DEC_9)).getByRole('form', { name: 'Add logwork' });
  fireEvent.keyDown(within(form).getByRole('combobox', { name: 'Category' }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'Dev' }));
  fireEvent.change(within(form).getByRole('textbox', { name: 'Content' }), { target: { value: 'Build the logwork page' } });
  fireEvent.click(within(form).getByRole('button', { name: 'Add line' }));
  expect(await within(day(DEC_9)).findByText(text)).toBeInTheDocument();
  expect(within(day(DEC_9)).getByRole('textbox', { name: 'Content' })).toHaveValue('Build the logwork page');
});

test('người không phải logwork: báo không cần logwork, không có ngày nào', async () => {
  setup(month({ required: false, categories: [], days: [] }));
  renderRoute(`/logwork/${MONTH}`);
  expect(await screen.findByText('You do not need to log work')).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Days of December 2026' })).not.toBeInTheDocument();
});

test('/logwork chuyển về tháng hiện tại; tháng hiện tại không có tháng sau', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T05:00:00.000Z'));
  const mock = setup();
  renderRoute('/logwork');
  await screen.findByRole('region', { name: DEC_9 });
  expect(callsTo(mock, PAGE)).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Previous month' })).toHaveAttribute('href', '/logwork/2026-11');
  expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
  expect(screen.queryByRole('link', { name: 'This month' })).not.toBeInTheDocument();
});

test('tháng trước: có tháng sau và nút về tháng này', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T05:00:00.000Z'));
  mockApi({ 'GET /api/me': () => json(memberMe), 'GET /api/logwork/2026-11': () => json(month({ month: '2026-11', days: [] })) });
  renderRoute('/logwork/2026-11');
  expect(await screen.findByRole('link', { name: 'Next month' })).toHaveAttribute('href', '/logwork/2026-12');
  expect(screen.getByRole('link', { name: 'This month' })).toHaveAttribute('href', '/logwork/2026-12');
  expect(screen.getByRole('link', { name: 'Previous month' })).toHaveAttribute('href', '/logwork/2026-10');
  expect(screen.getByText('This month has no working days to log yet.')).toBeInTheDocument();
});

test('tháng sai định dạng: trang không tìm thấy, không gọi API', async () => {
  setup();
  renderRoute('/logwork/2026-13');
  expect(await screen.findByText('Page not found.')).toBeInTheDocument();
});

const headMe: MeDto = {
  upn: 'h@x.vn',
  isOwner: false,
  employee: { personnelId: 'H1', fullName: 'Phạm Head', role: 'Head', unit: 'Ocean' },
};
const PEOPLE: LogworkPersonDto[] = [
  { personnelId: 'H1', label: 'H1 - Phạm Head (Ocean)' },
  { personnelId: 'P1', label: 'P1 - Nguyễn Văn A (Ocean)' },
];

test('Member: không có bộ chọn người', async () => {
  const mock = setup();
  renderRoute(`/logwork/${MONTH}`);
  await screen.findByRole('region', { name: DEC_9 });
  expect(screen.queryByRole('combobox', { name: 'Person' })).not.toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/logwork-people')).toHaveLength(0);
});

test('Head chọn người cùng Unit: tải logwork người đó, chỉ xem, đổi tháng giữ người', async () => {
  const mine = month({ person: { personnelId: 'H1', fullName: 'Phạm Head' } });
  const theirs = `GET /api/logwork/${MONTH}?person=P1`;
  const mock = mockApi({
    'GET /api/me': () => json(headMe),
    'GET /api/logwork-people': () => json(PEOPLE),
    [PAGE]: () => json(mine),
    [theirs]: () => json(month()),
  });
  renderRoute(`/logwork/${MONTH}`);
  await screen.findByRole('region', { name: DEC_9 });
  expect(within(day(DEC_9)).getByRole('button', { name: 'Add line' })).toBeEnabled();

  fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Person' }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'P1 - Nguyễn Văn A (Ocean)' }));
  await waitFor(() => expect(callsTo(mock, theirs)).toHaveLength(1));
  expect(await screen.findByText("Nguyễn Văn A's logwork. You can view it but not change it.")).toBeInTheDocument();
  await screen.findByRole('region', { name: DEC_8 });
  expect(within(day(DEC_8)).getByText('Build the logwork page')).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  for (const name of ['Add line', 'Edit line', 'Delete line']) expect(main.queryByRole('button', { name })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Previous month' })).toHaveAttribute('href', '/logwork/2026-11?person=P1');
});

test('person không được đọc: trang báo không có quyền với lời của server', async () => {
  const text = "You do not have permission to view this person's logwork.";
  mockApi({
    'GET /api/me': () => json(headMe),
    'GET /api/logwork-people': () => json(PEOPLE),
    [`GET /api/logwork/${MONTH}?person=X9`]: () => json({ error: text }, 403),
  });
  renderRoute(`/logwork/${MONTH}?person=X9`);
  expect(await screen.findByText(text)).toBeInTheDocument();
});

test('link thẳng tới người không có trong bộ chọn (đã nghỉ): ô chọn vẫn hiện người đó', async () => {
  mockApi({
    'GET /api/me': () => json(headMe),
    'GET /api/logwork-people': () => json(PEOPLE),
    [`GET /api/logwork/${MONTH}?person=X9`]: () => json(month({ person: { personnelId: 'X9', fullName: 'Lý Đã Nghỉ' } })),
  });
  renderRoute(`/logwork/${MONTH}?person=X9`);
  await screen.findByRole('region', { name: DEC_9 });
  expect(await screen.findByRole('combobox', { name: 'Person' })).toHaveTextContent('X9 - Lý Đã Nghỉ');
});
