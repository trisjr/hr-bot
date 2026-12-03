# HR Bot

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues of `trisjr/hr-portal`, managed via `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Đặt tên type, field, `kind` mới: tra tên tiếng Anh trong `GLOSSARY.md`. Quyết định đã chốt nằm ở `docs/adr/`. See `docs/agents/domain.md`.

### Thông báo Teams

Thẻ đi theo `apps/api/src/shared/ports/card-sender.ts` → `apps/api/src/notify/` (outbox `notifications`, dispatcher, flow client). Dựng flow Power Automate: `docs/power-automate-flow.md`.
