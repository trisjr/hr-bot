import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { COMMAND_NAMES } from './commands/parse.js';

interface Manifest {
  id: string;
  bots: { botId: string; scopes: string[]; commandLists: { scopes: string[]; commands: { title: string; description: string }[] }[] }[];
}

const manifest = JSON.parse(readFileSync(new URL('../../appPackage/manifest.json', import.meta.url), 'utf8')) as Manifest;

describe('appPackage/manifest.json', () => {
  test('command menu khớp COMMAND_NAMES', () => {
    const lists = manifest.bots[0]!.commandLists;
    expect(lists).toHaveLength(1);
    expect(lists[0]!.scopes.sort()).toEqual(['groupChat', 'personal']);
    expect(lists[0]!.commands.map((c) => c.title).sort()).toEqual([...COMMAND_NAMES].sort());
    for (const c of lists[0]!.commands) expect(c.description.length).toBeGreaterThan(0);
  });

  test('bot có scope personal, groupChat và team', () => {
    expect(manifest.bots[0]!.scopes.sort()).toEqual(['groupChat', 'personal', 'team']);
  });

  test('id và botId để placeholder, thay khi import vào Developer Portal', () => {
    expect(manifest.id).toBe('00000000-0000-0000-0000-000000000000');
    expect(manifest.bots[0]!.botId).toBe('00000000-0000-0000-0000-000000000000');
  });
});
