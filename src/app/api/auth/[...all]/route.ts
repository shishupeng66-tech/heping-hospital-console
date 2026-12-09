import { localAuth } from '@/lib/auth';
import { authHttpHandler } from '@/lib/auth/core';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = authHttpHandler(localAuth);
export const POST = GET;
