#!/bin/sh
set -eu

if [ ! -d "../backend/src" ] || [ ! -d "./src/app" ]; then
  echo "Fetching repository source archive..."
  rm -rf /tmp/task-src
  mkdir -p /tmp/task-src
  curl -fsSL "https://codeload.github.com/mqsurajsk08-glitch/task-ai7/tar.gz/refs/heads/main" | tar -xz --strip-components=1 -C /tmp/task-src
  mkdir -p ../backend ./src
  cp -af /tmp/task-src/backend/. ../backend/
  cp -af /tmp/task-src/web/src/. ./src/
  [ -d /tmp/task-src/web/public ] && mkdir -p ./public && cp -af /tmp/task-src/web/public/. ./public/ || true
  [ -f /tmp/task-src/web/next-env.d.ts ] && cp -af /tmp/task-src/web/next-env.d.ts ./next-env.d.ts || true
  [ ! -f ./package-lock.json ] && [ -f /tmp/task-src/web/package-lock.json ] && cp -af /tmp/task-src/web/package-lock.json ./package-lock.json || true
  rm -rf /tmp/task-src
fi

npm install --no-audit --no-fund
npm --prefix ../backend install --omit=dev --no-audit --no-fund
npm --prefix ../backend install --no-save typescript @nestjs/cli @types/node @types/express @types/bcryptjs @types/multer @types/passport-jwt @types/qrcode prisma --no-audit --no-fund
npx --prefix ../backend prisma generate --schema=../backend/prisma/schema.prisma
npm --prefix ../backend run build

rm -rf ./_backend
mkdir -p ./_backend
cp -af ../backend/dist ./_backend/dist
cp -af ../backend/node_modules ./_backend/node_modules
