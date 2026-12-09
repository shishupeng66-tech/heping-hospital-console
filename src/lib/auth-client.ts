'use client';
import { createAuthClient } from 'better-auth/react';
import { adminClient, usernameClient, inferAdditionalFields } from 'better-auth/client/plugins';
import type { auth } from './auth';
export const authClient = createAuthClient({
  plugins: [adminClient(), usernameClient(), inferAdditionalFields<typeof auth>()]
});
