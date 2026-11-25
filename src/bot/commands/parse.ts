export const COMMAND_NAMES = ['baomuon', 'dangkyot', 'chamcongho', 'xuatcong'] as const;

export type CommandName = (typeof COMMAND_NAMES)[number];

export interface Command {
  name: CommandName;
  args: string;
}

const isCommandName = (s: string): s is CommandName => (COMMAND_NAMES as readonly string[]).includes(s);

/** Bỏ `<at>…</at>` (mention trong group chat), bỏ `/` đầu, so tên không phân biệt hoa thường. */
export function parseCommand(text: string): Command | null {
  const cleaned = text.replace(/<at>.*?<\/at>/gi, ' ').trim().replace(/^\//, '');
  const match = /^(\S+)\s*([\s\S]*)$/.exec(cleaned);
  if (!match) return null;
  const name = match[1]!.toLowerCase();
  return isCommandName(name) ? { name, args: match[2]!.trim() } : null;
}
