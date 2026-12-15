import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const EmbeddedPostgres = require('embedded-postgres').default;

async function main() {
  const rootDir = path.resolve(__dirname, '..');
  const dataDir = path.join(rootDir, '.pgdata-test');
  if (fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'task_user',
    password: 'task_secure_password',
    port: 5433,
    persistent: false,
  });

  console.log('Initializing Embedded PostgreSQL 16...');
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('task_ai7');
  console.log('Embedded PostgreSQL started on port 5433.');

  try {
    const migrationsDir = path.join(rootDir, 'prisma', 'migrations');
    if (!fs.existsSync(migrationsDir) || fs.readdirSync(migrationsDir).length === 0) {
      console.log('Creating initial Prisma migration...');
      execSync('npx.cmd prisma migrate dev --name init --skip-seed', {
        cwd: rootDir,
        stdio: 'inherit',
      });
    } else {
      console.log('Deploying Prisma migrations...');
      execSync('npx.cmd prisma migrate deploy', {
        cwd: rootDir,
        stdio: 'inherit',
      });
    }

    console.log('Seeding database...');
    execSync('npx.cmd ts-node prisma/seed.ts', {
      cwd: rootDir,
      stdio: 'inherit',
    });

    console.log('Running Jest E2E integration & RBAC security suite...');
    execSync('npx.cmd jest --config ./test/jest-e2e.json --runInBand', {
      cwd: rootDir,
      stdio: 'inherit',
    });

    console.log('Verifying JSON backup snapshot...');
    execSync('npx.cmd ts-node scripts/backup-db.ts', {
      cwd: rootDir,
      stdio: 'inherit',
    });
  } finally {
    console.log('Stopping Embedded PostgreSQL...');
    await pg.stop();
  }
}

main().catch((err) => {
  console.error('E2E runner failed:', err);
  process.exit(1);
});
