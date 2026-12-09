import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { createLocalAuth, migrateAuth } from '../src/lib/auth/core.ts';
const directory=mkdtempSync(join(tmpdir(),'hospital-e2e-'));
const secret=randomBytes(48).toString('base64url');
const databasePath=join(directory,'auth.sqlite');
const local=createLocalAuth({databasePath,secret,baseURL:'http://localhost:3100'});
await migrateAuth(local);local.db.close();
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','localhost','--port','3100'],{stdio:'inherit',env:{...process.env,AUTH_DATABASE_PATH:databasePath,BETTER_AUTH_SECRET:secret,BETTER_AUTH_URL:'http://localhost:3100',NEXT_PUBLIC_SENTRY_DISABLED:'true',E2E_DATABASE_PATH:databasePath}});
// The test worker reads only the isolated database location and secret; never
// production credentials. No test accounts are created in the user's real DB.
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('../work',{recursive:true});writeFileSync('../work/e2e-runtime.json',JSON.stringify({databasePath,secret}),{mode:0o600});
const cleanup=()=>{child.kill('SIGTERM');};
process.on('SIGINT',cleanup);process.on('SIGTERM',cleanup);
child.on('exit',code=>{rmSync(directory,{recursive:true,force:true});rmSync('../work/e2e-runtime.json',{force:true});process.exit(code||0);});
