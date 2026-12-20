import { defineConfig } from 'drizzle-kit';

// drizzle-kit reads DATABASE_URL from the process; the db:* scripts load apps/api/.env first.
const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is required for drizzle-kit (copy .env.example to .env)');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
