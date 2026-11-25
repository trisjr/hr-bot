/**
 * Spike go/no-go của P0: kiểm tra 3 điều trên app "HR Bot (Dev)" qua tunnel.
 * 1. Lưu được conversation reference từ sự kiện cài app.
 * 2. Gửi chủ động được 1 thẻ.
 * 3. Bấm nút Action.Execute thì thẻ đổi nội dung.
 * Không phải code chạy thật; `teams-bot` dùng làm tài liệu tham khảo. Xem README.md cùng thư mục.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { App } from '@microsoft/teams.apps';
import { AdaptiveCard, ExecuteAction, TextBlock } from '@microsoft/teams.cards';

const STORE = '.spike/conversations.json';
const PORT = Number(process.env.PORT ?? 3978);
const CONTROL_PORT = PORT + 1;

type Saved = Record<string, { conversationId: string; savedAt: string; reference: unknown }>;

function load(): Saved {
  try {
    return JSON.parse(readFileSync(STORE, 'utf8')) as Saved;
  } catch {
    return {};
  }
}

function save(data: Saved): void {
  mkdirSync('.spike', { recursive: true });
  writeFileSync(STORE, JSON.stringify(data, null, 2));
}

function card(text: string): AdaptiveCard {
  return new AdaptiveCard(new TextBlock(text, { wrap: true })).withActions(
    new ExecuteAction({ title: 'Ping', verb: 'ping' }),
  );
}

const asAttachment = (content: unknown) => ({
  contentType: 'application/vnd.microsoft.card.adaptive',
  content,
});

const app = new App({
  clientId: process.env.ENTRA_CLIENT_ID,
  clientSecret: process.env.ENTRA_CLIENT_SECRET,
  tenantId: process.env.ENTRA_TENANT_ID,
});

// 1. Lưu conversation reference khi app được cài.
app.on('install.add', ({ activity, ref, log }) => {
  const key = activity.from.aadObjectId ?? activity.from.id;
  const data = load();
  data[key] = { conversationId: activity.conversation.id, savedAt: new Date().toISOString(), reference: ref };
  save(data);
  log.info(`Đã lưu conversation của ${key}: ${activity.conversation.id}`);
  return Promise.resolve();
});

// 3. Bấm nút thì trả thẻ mới.
app.on('card.action', ({ activity, log }) => {
  log.info(`Nhận Action.Execute verb=${activity.value.action.verb}`);
  return Promise.resolve({
    statusCode: 200,
    type: 'application/vnd.microsoft.card.adaptive' as const,
    value: card(`Đã nhận lúc ${new Date().toISOString()}`),
  });
});

// 2. Gửi chủ động 1 thẻ tới mọi conversation đã lưu. Route nằm ở cổng riêng, chỉ nghe localhost.
async function sendToAll(): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  for (const [key, { conversationId }] of Object.entries(load())) {
    try {
      const sent = await app.send(conversationId, {
        type: 'message',
        attachments: [asAttachment(card('Thẻ thử gửi chủ động. Bấm Ping để đổi nội dung.'))],
      });
      results[key] = `ok ${sent.id}`;
    } catch (e) {
      results[key] = `lỗi: ${String(e)}`;
    }
  }
  return results;
}

createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/spike/send') {
    res.writeHead(404).end();
    return;
  }
  void sendToAll().then((results) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(results, null, 2));
  });
}).listen(CONTROL_PORT, '127.0.0.1');

await app.start(PORT);
console.log(`Bot: cổng ${PORT} (/api/messages). Gửi thẻ: POST http://127.0.0.1:${CONTROL_PORT}/spike/send`);
