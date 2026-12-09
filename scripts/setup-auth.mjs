import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { createInterface, emitKeypressEvents } from 'node:readline';
import { createLocalAuth, migrateAuth } from '../src/lib/auth/core.ts';
import { accountService } from '../src/lib/auth/accounts.ts';

// Never print secrets or accept a default password. Run only from this checkout.
const envPath = resolve('.env.local');
let contents = existsSync(envPath) ? readFileSync(envPath, 'utf8') : 'NEXT_PUBLIC_SENTRY_DISABLED=true\n';
if (!process.env.BETTER_AUTH_SECRET) {
  const secret = randomBytes(48).toString('base64url');
  contents += `\nBETTER_AUTH_SECRET=${secret}\n`;
  process.env.BETTER_AUTH_SECRET = secret;
}
if (!process.env.BETTER_AUTH_URL) contents += '\nBETTER_AUTH_URL=http://localhost:3000\n';
writeFileSync(envPath, contents, { mode: 0o600 }); chmodSync(envPath, 0o600);
const local = createLocalAuth({ databasePath: resolve(process.env.AUTH_DATABASE_PATH || './data/auth.sqlite'), secret: process.env.BETTER_AUTH_SECRET, baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3000' });
await migrateAuth(local);
if (process.argv.includes('--migrate-only')) { console.log('本地认证数据库迁移完成。'); local.db.close(); process.exit(0); }
if (local.db.prepare('SELECT COUNT(*) AS count FROM user').get().count) { console.log('已有员工账号，禁止重复初始化。数据库迁移完成。'); local.db.close(); process.exit(0); }
if (!process.stdin.isTTY || !process.stdout.isTTY) { console.error('请在本机交互终端运行 bun run auth:setup，安全输入首位管理员密码。'); local.db.close(); process.exit(1); }
const terminal=createInterface({ input:process.stdin, output:process.stdout });
const ask=(question)=>new Promise(resolve=>terminal.question(question,resolve));
const username=await ask('首位管理员用户名/工号（2–40 位字母数字等）: ');
const name=await ask('管理员姓名: ');
terminal.close();
async function password(prompt) {
 process.stdout.write(prompt); emitKeypressEvents(process.stdin); process.stdin.setRawMode(true); process.stdin.resume();
 return new Promise((resolve,reject)=>{
  let value='';
  const done=()=>{process.stdin.off('keypress',listener);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');};
  function listener(text,key) {
   if(key?.ctrl && key.name==='c'){done();reject(new Error('已取消'));return;}
   if(key?.name==='return'){done();resolve(value);return;}
   if(key?.name==='backspace'){value=value.slice(0,-1);return;}
   if(text && !key?.ctrl && !key?.meta) value+=text;
  }
  process.stdin.on('keypress',listener);
 });
}
try {
 const first=await password('初始密码（至少 12 位，输入不回显）: ');
 const confirm=await password('确认初始密码: ');
 if(first!==confirm) throw new Error('两次密码不一致');
 await accountService(local).initialize({username,name,password:first,role:'admin'});
 console.log('首位管理员创建成功。首次登录后必须修改密码。');
} catch(error) {console.error(error instanceof Error ? error.message : '初始化失败');process.exitCode=1;}
finally {local.db.close();}
