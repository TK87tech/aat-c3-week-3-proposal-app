import { mkdtempSync, rmSync } from 'fs';
import { createServer, type AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import EmbeddedPostgres from 'embedded-postgres';
import type { TestProject } from 'vitest/node';

declare module 'vitest' { export interface ProvidedContext { pgPort: number } }

const freePort = () => new Promise<number>((ok, no) => {
  const s = createServer().once('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)); });
});

/** A real Postgres server in a temporary folder, reachable from this computer only. */
export default async function (project: TestProject) {
  const port = await freePort();
  const folder = mkdtempSync(join(tmpdir(), 'koya-pg-'));
  const pg = new EmbeddedPostgres({
    databaseDir: join(folder, 'data'), port, user: 'postgres', password: 'local-test-only', persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {}, onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  project.provide('pgPort', port);
  return async () => { await pg.stop(); rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
}
