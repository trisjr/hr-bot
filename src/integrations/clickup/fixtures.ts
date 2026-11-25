import { readdirSync, readFileSync } from 'node:fs';

/** Task thô ở dạng JSON của ClickUp, dùng cho test. */
export interface FixtureTask {
  id: string;
  name: string;
  assignees: { id: number | string }[];
  date_updated?: string;
  markdown_description?: string | null;
}

const DIR = new URL('./__fixtures__/', import.meta.url);

export function loadFixture(name: string): FixtureTask {
  return JSON.parse(readFileSync(new URL(name, DIR), 'utf8')) as FixtureTask;
}

export function listFixtures(prefix: string): string[] {
  return readdirSync(DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort();
}
