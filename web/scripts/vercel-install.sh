#!/bin/sh
set -eu

if [ ! -d "../backend/src" ]; then
  echo "Fetching repository source archive..."
  curl -fsSL "https://codeload.github.com/mqsurajsk08-glitch/task-ai7/tar.gz/refs/heads/main" | tar -xz --strip-components=1 -C ..
fi

npm install --no-audit --no-fund
npm --prefix ../backend install --omit=dev --no-audit --no-fund
npm --prefix ../backend install --no-save typescript @nestjs/cli @types/node @types/express @types/bcryptjs @types/multer @types/passport-jwt @types/qrcode prisma --no-audit --no-fund
npx --prefix ../backend prisma generate --schema=../backend/prisma/schema.prisma
npm --prefix ../backend run build
