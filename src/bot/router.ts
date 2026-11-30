import { parseActionData } from '../cards/action-data.js';
import { parseCommand } from './commands/parse.js';
import { runExport } from './commands/export.js';
import { showLateNoticeForm, submitLateNotice } from './commands/late-notice.js';
import { showOtRequestForm, submitOtRequest } from './commands/ot-request.js';
import { showProxyForm, submitProxy } from './commands/proxy.js';
import { notice, type BotDeps, type CardResult, type Reply } from './deps.js';
import { handleDecision } from './handlers/approval.js';
import { handleSubmitExplanation } from './handlers/explanation.js';
import { handleLateReason } from './handlers/late.js';
import { handleRecheckLogwork } from './handlers/logwork.js';
import { handleOtPunch } from './handlers/ot-punch.js';
import { handlePunch } from './handlers/punch.js';
import { resolveActor } from './identity.js';

export const UNKNOWN_USER = 'Chưa nhận ra bạn, liên hệ HR.';

export const MESSAGE_FAILED = 'Bot gặp lỗi khi xử lý lệnh, vui lòng thử lại sau ít phút.';

export const HELP_TEXT = [
  'Các lệnh của HR Bot:',
  '/baomuon: báo trước sẽ đi muộn',
  '/dangkyot: đăng ký OT',
  '/chamcongho: chấm công hộ (Admin)',
  '/xuatcong [MM/YYYY]: xuất bảng công tháng (Admin)',
].join('\n');

/** Verb mà thẻ thuộc về một người: chỉ chính người đó được bấm. */
const OWNED_VERBS = new Set(['punch', 'otPunch', 'lateReason', 'recheckLogwork', 'explain']);

export async function routeAction(
  deps: BotDeps,
  i: { aadObjectId: string; verb: string; data: unknown },
): Promise<CardResult> {
  const a = parseActionData(i.verb, i.data);
  if (a === null) return notice('Thẻ không hợp lệ hoặc không còn dùng được.');
  const actor = await resolveActor(deps, i.aadObjectId);
  if (actor === null) return notice(UNKNOWN_USER);
  if (OWNED_VERBS.has(a.verb) && 'personnelId' in a && a.personnelId !== actor.personnelId) {
    deps.logger.error('Bấm thẻ của người khác', { actor: actor.personnelId, verb: a.verb });
    return notice('Thẻ này không phải của bạn.');
  }

  switch (a.verb) {
    case 'punch':
      return handlePunch(deps, actor, a);
    case 'otPunch':
      return handleOtPunch(deps, actor, a);
    case 'lateReason':
      return handleLateReason(deps, actor, a);
    case 'recheckLogwork':
      return handleRecheckLogwork(deps, actor, a);
    case 'explain':
      return handleSubmitExplanation(deps, actor, a);
    case 'decide':
      return handleDecision(deps, actor, a);
    case 'lateNotice':
      return submitLateNotice(deps, actor, a);
    case 'otRequest':
      return submitOtRequest(deps, actor, a);
    case 'proxy':
      return submitProxy(deps, actor, a);
  }
}

/**
 * Trả lời tin nhắn gõ chữ. Lỗi bất ngờ (kể cả gửi trả lời lỗi): ghi log, báo người gõ một câu ngắn;
 * gửi câu đó cũng lỗi thì chỉ ghi log.
 */
export async function routeMessage(deps: BotDeps, i: { aadObjectId: string; text: string }, reply: Reply): Promise<void> {
  try {
    await dispatchMessage(deps, i, reply);
  } catch (e) {
    deps.logger.error('Lỗi khi xử lý lệnh', { aadObjectId: i.aadObjectId, error: String(e) });
    try {
      await reply({ text: MESSAGE_FAILED });
    } catch (e2) {
      deps.logger.error('Không gửi được câu báo lỗi lệnh', { aadObjectId: i.aadObjectId, error: String(e2) });
    }
  }
}

async function dispatchMessage(deps: BotDeps, i: { aadObjectId: string; text: string }, reply: Reply): Promise<void> {
  const command = parseCommand(i.text);
  if (command === null) return reply({ text: HELP_TEXT });
  const actor = await resolveActor(deps, i.aadObjectId);
  if (actor === null) return reply({ text: UNKNOWN_USER });
  switch (command.name) {
    case 'baomuon':
      return showLateNoticeForm(deps, actor, reply);
    case 'dangkyot':
      return showOtRequestForm(deps, actor, reply);
    case 'chamcongho':
      return showProxyForm(deps, actor, reply);
    case 'xuatcong':
      return runExport(deps, actor, command.args, reply);
  }
}
