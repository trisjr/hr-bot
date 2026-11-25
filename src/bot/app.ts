/**
 * Ghép Microsoft Teams SDK (`@microsoft/teams.apps` 2.2.1) vào handler của bot.
 *
 * File này không có unit test: mọi logic nằm ở `respondToAction`, `routeMessage`, `handleInstall`
 * và `TeamsCardSender` (đều có test với `TeamsTransport` giả). Phần còn lại chỉ đổi kiểu
 * giữa SDK và các hàm đó, và được kiểm khi chạy thật trên "HR Bot (Dev)" (Task 18, cần E1a).
 */
import type { App } from '@microsoft/teams.apps';
import type { Card } from '../cards/common.js';
import type { TeamsTransport } from './card-sender.js';
import type { BotDeps, Reply } from './deps.js';
import { handleInstall } from './identity.js';
import { respondToAction, routeMessage } from './router.js';

const asMessage = (card: Card) => ({
  type: 'message' as const,
  attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', content: card }],
});

export function createTransport(app: App): TeamsTransport {
  return {
    async send(conversationId, card) {
      const sent = await app.send(conversationId, asMessage(card));
      return { id: sent.id };
    },
    async update(conversationId, activityId, card) {
      await app.api.conversations.activities(conversationId).update(activityId, asMessage(card));
    },
  };
}

const CONVERSATION_TYPES = ['personal', 'groupChat', 'channel'] as const;
type ConversationType = (typeof CONVERSATION_TYPES)[number];
/** Chỉ coi là chat 1-1 khi Teams nói đúng `personal`; giá trị lạ đi nhánh chỉ ghi log, không lưu. */
const asConversationType = (t: string | undefined): ConversationType =>
  CONVERSATION_TYPES.find((c) => c === t) ?? 'channel';

export function registerHandlers(app: App, deps: BotDeps, transport: TeamsTransport): void {
  app.on('install.add', async ({ activity, api, ref }) => {
    const aadObjectId = activity.from.aadObjectId ?? activity.from.id;
    const conversationType = asConversationType(activity.conversation.conversationType);
    let upn: string | null = null;
    if (conversationType === 'personal') {
      try {
        const member = await api.conversations.members(activity.conversation.id).getById(activity.from.id);
        upn = member.userPrincipalName ?? member.email ?? null;
      } catch (e) {
        deps.logger.error('Không đọc được thông tin người cài app', { aadObjectId, error: String(e) });
      }
    }
    await handleInstall(deps, {
      conversationType,
      conversationId: activity.conversation.id,
      aadObjectId,
      upn,
      reference: ref,
    });
  });

  app.on('card.action', async ({ activity }) => {
    const action = activity.value.action;
    return respondToAction(deps, transport, {
      aadObjectId: activity.from.aadObjectId ?? activity.from.id,
      verb: action.verb ?? '',
      data: action.data,
      conversationId: activity.conversation.id,
      replyToId: activity.replyToId ?? null,
    });
  });

  app.on('message', async (ctx) => {
    const reply: Reply = async (content) => {
      await ctx.send('text' in content ? { type: 'message', text: content.text } : asMessage(content.card));
    };
    const from = ctx.activity.from;
    await routeMessage(deps, { aadObjectId: from.aadObjectId ?? from.id, text: ctx.activity.text ?? '' }, reply);
  });
}
