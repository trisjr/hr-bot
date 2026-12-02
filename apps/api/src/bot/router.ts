import type { Employee } from '../shared/model/employee.js';
import { parseActionData } from './action-data.js';
import { submitLateNotice } from './commands/late-notice.js';
import { submitOtRequest } from './commands/ot-request.js';
import { submitProxy } from './commands/proxy.js';
import { notice, type BotDeps } from './deps.js';
import { handleDecision } from './handlers/approval.js';
import { handleSubmitExplanation } from './handlers/explanation.js';
import { handleLateReason } from './handlers/late.js';
import { handleRecheckLogwork } from './handlers/logwork.js';
import { handleOtPunch } from './handlers/ot-punch.js';
import { handlePunch } from './handlers/punch.js';
import type { ActionResult } from './view.js';

/** Verb mà thẻ thuộc về một người: chỉ chính người đó được bấm. */
const OWNED_VERBS = new Set(['punch', 'otPunch', 'lateReason', 'recheckLogwork', 'explain']);

/**
 * Xử lý một lượt bấm. `actor` phải lấy qua `employeeByUpn` (chỉ nhân viên `Active`); router tin `actor`
 * và không tự kiểm tra lại trạng thái hoạt động.
 */
export async function routeAction(
  deps: BotDeps,
  i: { actor: Employee; verb: string; data: unknown },
): Promise<ActionResult> {
  const { actor } = i;
  const a = parseActionData(i.verb, i.data);
  if (a === null) return notice('This card is invalid or no longer usable.');
  if (OWNED_VERBS.has(a.verb) && 'personnelId' in a && a.personnelId !== actor.personnelId) {
    deps.logger.error('Bấm thẻ của người khác', { actor: actor.personnelId, verb: a.verb });
    return notice('This card does not belong to you.');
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
