// Dựng site SharePoint giả cho test: FakeGraph đã có schema, cùng GraphClient trỏ vào nó.
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { FakeGraph, type FakeGraphOptions } from '../graph/fake-graph.js';
import { GraphClient } from '../graph/graph-client.js';
import { ListStore, resolveListIds } from '../list-store.js';
import { SCHEMA, type ListName } from '../schema.js';

export const SITE_ID = 'site-1';

export function graphOver(fetch: typeof globalThis.fetch, clock = new FakeClock(new Date('2026-12-07T01:00:00Z'))) {
  const sleeps: number[] = [];
  const graph = new GraphClient({
    fetch,
    token: { getToken: () => Promise.resolve('test-token') },
    clock,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
  });
  return { graph, sleeps };
}

export async function fakeSite(o: FakeGraphOptions = {}) {
  const fake = new FakeGraph(o);
  fake.installSchema(Object.values(SCHEMA));
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const { graph, sleeps } = graphOver(fake.fetch, clock);
  const ids = await resolveListIds(graph, SITE_ID);
  /** Mỗi lần gọi trả một `ListStore` mới; `client` khác để giả lập instance khác. */
  const store = (name: ListName, client: GraphClient = graph) => new ListStore(client, SITE_ID, ids[name], SCHEMA[name]);
  return { fake, graph, sleeps, clock, ids, store };
}

export type FakeSite = Awaited<ReturnType<typeof fakeSite>>;
