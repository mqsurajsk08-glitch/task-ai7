// eslint-disable-next-line @typescript-eslint/no-var-requires
const EmbeddedPostgres = require('embedded-postgres').default;
import * as path from 'path';

async function main() {
  const dataDir = path.resolve(__dirname, '..', '.pgdata');
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'task_user',
    password: 'task_secure_password',
    port: 5433,
    persistent: true,
  });

  try {
    await pg.initialise();
  } catch (err: any) {
    if (!String(err?.message || '').includes('already exists')) {
      console.log('Database directory initialized or resuming existing cluster.');
    }
  }

  await pg.start();
  try {
    await pg.createDatabase('task_ai7');
    console.log('Created database task_ai7.');
  } catch {
    console.log('Database task_ai7 already exists.');
  }

  console.log('Embedded PostgreSQL running at postgresql://task_user:task_secure_password@localhost:5433/task_ai7');

  const shutdown = async () => {
    console.log('Stopping Embedded PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start embedded PostgreSQL:', err);
  process.exit(1);
});
