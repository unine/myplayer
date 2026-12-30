// The small part of D1 the player uses, on top of Node's built-in SQLite.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function fakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_playlists.sql', import.meta.url), 'utf8'));
  const prepare = (sql, values = []) => {
    const params = Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]));
    const statement = () => sqlite.prepare(sql);
    return {
      bind: (...next) => prepare(sql, next),
      first: async () => statement().get(params) ?? null,
      run: async () => ({ meta: { changes: Number(statement().run(params).changes) } }),
      execute: () => (/^SELECT/.test(sql) ? { results: statement().all(params) } : statement().run(params)),
    };
  };
  return { prepare, batch: async (statements) => statements.map((s) => s.execute()) };
}
