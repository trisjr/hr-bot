// Rủi ro ở plan P2 mục 3 ("Kích thước nhật ký thẻ"): cảnh báo gộp lỗi gửi của `src/jobs/send.ts` ở cỡ lỗi lớn
// vẫn nằm gọn trong `Payload` của nhật ký thẻ (codec thật, `PAYLOAD_MAX_CHARS`) khi cả công ty lỗi cùng lúc.
// Nhật ký `REPORT` không còn giữ nội dung báo cáo (báo cáo dựng lại trên site), nên không còn gì để đo ở đó.
import { expect, test } from 'vitest';
import { LoggingCardSender } from '../bot/logging-card-sender.js';
import { encodeJson, PAYLOAD_MAX_CHARS } from '../data/codecs.js';
import { createSharePointRepos } from '../data/index.js';
import { fakeSite, SITE_ID } from '../data/testing/fake-site.js';
import { RecordingCardSender } from '../shared/fakes/recording-card-sender.js';
import { cardKey, type CardIntent, type CardTarget } from '../shared/ports/card-sender.js';
import { parseLocalDate } from '../shared/time.js';
import { ALERT_MAX_LINES, sendFailureMessage, type SendFailure } from './send.js';

const FRIDAY = parseLocalDate('2026-12-11');
const OWNER: CardTarget = { kind: 'email', email: 'owner@tenomad.com' };

test('cảnh báo gộp lỗi gửi: 25 người × 4 thẻ lỗi, lỗi dài 2.000 ký tự, vẫn ghi được nhật ký và gửi được', async () => {
  const site = await fakeSite();
  const repos = await createSharePointRepos({ graph: site.graph, siteId: SITE_ID, clock: site.clock, warn: () => undefined });
  const cards = new LoggingCardSender(new RecordingCardSender(site.clock), repos.botState);
  const failures: SendFailure[] = Array.from({ length: 100 }, (_, i) => ({
    key: `CARD-${FRIDAY}-CHECK_IN-${i}`,
    target: { kind: 'person', personnelId: `TNM${String((i % 25) + 1).padStart(3, '0')}` },
    kind: 'CHECK_IN',
    error: `GraphError: ${'x'.repeat(2000)}`,
  }));
  const intent: CardIntent = {
    kind: 'ADMIN_ALERT',
    workDate: FRIDAY,
    alertId: 'SEND-FAILED-test',
    message: sendFailureMessage('CHAIN_1800:2026-12-11', failures),
  };
  expect(intent.message).toContain(`… và ${100 - ALERT_MAX_LINES} thẻ khác`);
  expect(encodeJson({ target: OWNER, intent }).length).toBeLessThan(PAYLOAD_MAX_CHARS / 6);

  await cards.send(OWNER, intent);
  expect((await repos.botState.getCard(cardKey(OWNER, intent)))?.status).toBe('Đã gửi');
});
