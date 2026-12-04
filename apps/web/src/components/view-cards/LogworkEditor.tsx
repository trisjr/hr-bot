import type {
  CheckOutViewDto,
  LogworkEditorDto,
  LogworkEntryDto,
  LogworkEntryStatus,
  LogworkSuggestionDto,
} from '@hr-bot/contract';
import { AlertTriangleIcon, ClipboardListIcon, CopyPlusIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';

import { ChoiceRow, FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { busyProps, type Act } from './shared';

const STATUSES: LogworkEntryStatus[] = ['Done', 'In Progress'];

type LineFields = Omit<LogworkEntryDto, 'lineId'>;

/**
 * Form một dòng logwork. Nút gửi khóa khi thiếu hạng mục, nội dung rỗng sau khi cắt khoảng trắng, hoặc chưa đổi gì
 * so với `initial`. Gửi nội dung đã cắt khoảng trắng. Có `suggestion` thì các dòng gợi ý đứng đầu form; bấm một dòng thì
 * điền sẵn hạng mục và nội dung, người nhập chọn trạng thái rồi gửi (#59).
 */
export function LineForm({
  name,
  categories,
  initial,
  submitLabel,
  busyKey,
  act,
  onSubmit,
  onCancel,
  suggestion = null,
}: {
  name: string;
  categories: string[];
  initial: LineFields;
  submitLabel: string;
  busyKey: string;
  act: Act;
  onSubmit: (fields: LineFields) => void;
  onCancel?: () => void;
  suggestion?: LogworkSuggestionDto | null;
}) {
  const [category, setCategory] = useState(initial.category);
  const [content, setContent] = useState(initial.content);
  const [status, setStatus] = useState(initial.status);
  const fields = { category, content: content.trim(), status };
  const unchanged = fields.category === initial.category && fields.content === initial.content && status === initial.status;
  const ready = category !== '' && fields.content !== '' && !unchanged;
  const busy = busyProps(act, busyKey);
  // FormField gắn id cho con trực tiếp (Select gốc không dựng phần tử), nên trigger nhận cùng id để nhãn trỏ tới nó.
  const categoryId = useId();
  const suggestionId = useId();
  // Dòng đang sửa giữ hạng mục hiện tại dù đã ngừng dùng hay đổi tên (#67).
  const options = initial.category !== '' && !categories.includes(initial.category) ? [initial.category, ...categories] : categories;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) onSubmit(fields);
  };

  return (
    <form aria-label={name} onSubmit={submit} className="flex flex-col gap-3 rounded-md border bg-muted/30 p-3">
      {suggestion !== null && (
        <div className="flex flex-col gap-1.5">
          <p id={suggestionId} className="label-caps text-label">
            In progress on {formatDate(suggestion.from)}
          </p>
          <ul aria-labelledby={suggestionId} className="flex flex-col gap-1.5">
            {suggestion.lines.map((l) => (
              <li key={`${l.category}|${l.content}`}>
                <Button
                  variant="outline"
                  className="h-auto min-h-11 w-full items-start justify-start py-2.5 text-left whitespace-normal md:min-h-9 md:py-2"
                  disabled={busy.disabled}
                  onClick={() => {
                    setCategory(l.category);
                    setContent(l.content);
                  }}
                >
                  <CopyPlusIcon className="mt-0.5 text-muted-foreground" aria-hidden="true" />
                  <span className="line-clamp-2 min-w-0 break-words">
                    <span className="font-semibold">{l.category}</span>: {l.content}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <FormField
        label="Category"
        hint={options.length === 0 ? 'No logwork categories yet. Ask Admin to add one.' : undefined}
      >
        <Select value={category} onValueChange={setCategory} disabled={options.length === 0} {...{ id: categoryId }}>
          <SelectTrigger id={categoryId} className="w-full">
            <SelectValue placeholder="Choose a category" />
          </SelectTrigger>
          <SelectContent>
            {options.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField label="Content" counter={`${content.length}/500`}>
        <Textarea
          name="content"
          maxLength={500}
          rows={2}
          placeholder="What did you work on?"
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
      </FormField>
      <RadioGroup
        value={status}
        onValueChange={(v) => setStatus(v as LogworkEntryStatus)}
        aria-label="Status"
        className="grid grid-cols-2 gap-2"
      >
        {STATUSES.map((s) => (
          <ChoiceRow key={s} label={s} selected={status === s} className="items-center p-2.5">
            <RadioGroupItem value={s} />
          </ChoiceRow>
        ))}
      </RadioGroup>
      <div className="flex gap-2">
        {/* Nút viền: amber trong panel này chỉ dành cho nút Check-out. */}
        <Button type="submit" variant="outline" size="lg" loading={busy.loading} disabled={busy.disabled || !ready}>
          {submitLabel}
        </Button>
        {onCancel !== undefined && (
          <Button variant="ghost" size="lg" onClick={onCancel} disabled={busy.disabled}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** Một dòng logwork: hạng mục, trạng thái, nội dung; sửa ngay tại dòng, xóa sau khi xác nhận. `readOnly`: không có nút. */
export function EntryRow({
  entry,
  categories,
  base,
  act,
  readOnly = false,
}: {
  entry: LogworkEntryDto;
  categories: string[];
  base: { personnelId: string; workDate: string };
  act: Act;
  readOnly?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const target = { ...base, lineId: entry.lineId };
  const editKey = `logwork-edit-${entry.lineId}`;
  const deleteKey = `logwork-delete-${entry.lineId}`;

  if (editing) {
    return (
      <li className="p-2">
        <LineForm
          name="Edit logwork line"
          categories={categories}
          initial={entry}
          submitLabel="Save"
          busyKey={editKey}
          act={act}
          onSubmit={(fields) => act.run(editKey, { verb: 'editLogwork', ...target, ...fields })}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className={cn('flex items-start gap-2 py-2 pl-3', readOnly ? 'pr-3' : 'pr-1.5')}>
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs font-semibold text-foreground">{entry.category}</span>
          <Badge variant={entry.status === 'Done' ? 'success' : 'outline'}>{entry.status}</Badge>
        </div>
        <p className="text-sm break-words whitespace-pre-wrap text-foreground">{entry.content}</p>
      </div>
      {!readOnly && (
        <div className="flex shrink-0">
          <Button variant="ghost" size="icon" aria-label="Edit line" onClick={() => setEditing(true)} disabled={act.busy !== null}>
            <PencilIcon aria-hidden="true" />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Delete line" {...busyProps(act, deleteKey)}>
                <Trash2Icon aria-hidden="true" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="bg-popover shadow-none">
              <AlertDialogHeader>
                <AlertDialogTitle className="font-display">Delete this logwork line?</AlertDialogTitle>
                <AlertDialogDescription className="break-words">
                  {entry.category}: {entry.content}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => act.run(deleteKey, { verb: 'deleteLogwork', ...target })}
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </li>
  );
}

/**
 * Logwork hôm nay nhập ngay trên màn Check-out chiều: các dòng đã nhập, cảnh báo khi chưa có dòng nào, và form thêm dòng.
 * Không chặn Check-out.
 */
export function LogworkEditorBlock({ v, editor, act }: { v: CheckOutViewDto; editor: LogworkEditorDto; act: Act }) {
  const { categories, entries } = editor;
  const base = { personnelId: v.personnelId, workDate: v.workDate };
  const count = entries.length;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <ClipboardListIcon className="size-3.5 text-info" aria-hidden="true" />
          Today's logwork
        </p>
        <Badge variant="outline" className="text-[11px] tabular-nums">
          {count} {count === 1 ? 'item' : 'items'}
        </Badge>
      </div>
      {count === 0 ? (
        <Alert variant="warning" role="status">
          <AlertTriangleIcon aria-hidden="true" />
          <AlertDescription>
            <p>No logwork for today yet. Add at least one line.</p>
          </AlertDescription>
        </Alert>
      ) : (
        <ul aria-label="Today's logwork" className="flex flex-col divide-y rounded-md border">
          {/* Khóa theo cả nội dung: sửa thành công thì dòng dựng lại và đóng form sửa. */}
          {entries.map((e) => (
            <EntryRow
              key={`${e.lineId}|${e.category}|${e.status}|${e.content}`}
              entry={e}
              categories={categories}
              base={base}
              act={act}
            />
          ))}
        </ul>
      )}
      {/* Dòng mới về thì danh sách lineId đổi, form dựng lại rỗng; server từ chối thì bản nháp còn nguyên. */}
      <LineForm
        key={entries.map((e) => e.lineId).join(' ')}
        name="Add logwork"
        categories={categories}
        initial={{ category: '', content: '', status: 'Done' }}
        submitLabel="Add line"
        busyKey="logwork-add"
        act={act}
        suggestion={editor.suggestion}
        onSubmit={(fields) => act.run('logwork-add', { verb: 'addLogwork', ...base, ...fields })}
      />
    </div>
  );
}
