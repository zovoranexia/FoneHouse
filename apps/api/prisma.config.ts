import { defineConfig } from 'prisma/config';

// Environment variables (DATABASE_URL, ...) come from the repo-root .env, loaded
// by `dotenv -e ../../.env --` in the package.json scripts.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Not just `tsx`: inside the production image node_modules/.bin is not on PATH when the seed is started with prisma directly.
    seed: 'node ./node_modules/tsx/dist/cli.mjs prisma/seed.ts',
  },
});
