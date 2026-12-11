import 'server-only';
import { resolve } from 'node:path';
import { createLocalAuth } from './core.ts';

const globalAuth = globalThis as typeof globalThis & {
  hospitalAuth?: ReturnType<typeof createLocalAuth>;
};
export const localAuth =
  globalAuth.hospitalAuth ??
  createLocalAuth({
    databasePath: resolve(
      /* turbopackIgnore: true */ process.env.AUTH_DATABASE_PATH || './data/auth.sqlite'
    ),
    secret: process.env.BETTER_AUTH_SECRET || '',
    baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3000'
  });
if (process.env.NODE_ENV !== 'production') globalAuth.hospitalAuth = localAuth;
export const auth = localAuth.auth;
