import { randomBytes } from 'node:crypto';
import { mkdirSync, existsSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const directory = resolve('data');
mkdirSync(directory, { recursive: true, mode: 0o700 });
const secretPath = resolve(directory, 'gateway-secrets.json');
if (!existsSync(secretPath)) {
  writeFileSync(secretPath, JSON.stringify({ username: 'heping', password: randomBytes(30).toString('base64url'), encryptionKey: randomBytes(32).toString('hex') }), { mode: 0o600, flag: 'wx' });
}
chmodSync(secretPath, 0o600);
const envPath = resolve(directory, 'gateway.env');
if (!existsSync(envPath)) writeFileSync(envPath, `GATEWAY_SESSION_SECRET=${randomBytes(32).toString('hex')}\nGATEWAY_CRYPTO_SECRET=${randomBytes(32).toString('hex')}\n`, { mode: 0o600, flag: 'wx' });
const compose = ['compose', '--env-file', envPath, '-f', 'deploy/new-api/compose.yml', 'up', '-d'];
if (spawnSync('docker', compose, { stdio: 'inherit' }).status !== 0) process.exit(1);
const base = 'http://127.0.0.1:3011';
async function api(path, body, headers = {}) {
  const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const value = await response.json();
  if (!response.ok || !value.success) throw new Error('网关接口未完成：' + path);
  return value.data;
}
let ready = false;
for (let attempt = 0; attempt < 30; attempt++) { try { await api('/api/setup'); ready = true; break; } catch { await new Promise(r => setTimeout(r, 1000)); } }
if (!ready) throw new Error('网关未就绪，请检查 Docker 日志');
const secret = JSON.parse(readFileSync(secretPath, 'utf8'));
const setup = await api('/api/setup');
if (!setup.status) await api('/api/setup', { username: secret.username, password: secret.password, confirmPassword: secret.password, SelfUseModeEnabled: true, DemoSiteEnabled: false });
const login = await api('/api/user/login', { username: secret.username, password: secret.password });
if (!login.access_token || !login.user?.id) throw new Error('网关登录响应不兼容');
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.access_token}`, 'New-Api-User': String(login.user.id) };
for (const [key, value] of Object.entries({ RegisterEnabled: 'false', PasswordRegisterEnabled: 'false', RetryTimes: '0', LogConsumeEnabled: 'true', DefaultUseAutoGroup: 'false' })) {
  const response = await fetch(base + '/api/option/', { method: 'PUT', headers, body: JSON.stringify({ key, value }) });
  const result = await response.json();
  if (!result.success) throw new Error('安全选项配置失败：' + key);
}
// Seed the current official DeepSeek Flash peak-price ceiling only when missing.
const optionResponse=await fetch(base+'/api/option/',{headers});const optionResult=await optionResponse.json();if(!optionResult.success)throw new Error('无法读取计费配置');
const optionMap=Object.fromEntries(optionResult.data.map(item=>[item.key,item.value]));
for(const [key,rate] of Object.entries({ModelRatio:0.15,CompletionRatio:4,CacheRatio:0.02,CreateCacheRatio:1})){
  const values=JSON.parse(optionMap[key]||'{}');if(values['deepseek-flash']!==undefined)continue;values['deepseek-flash']=rate;
  const response=await fetch(base+'/api/option/',{method:'PUT',headers,body:JSON.stringify({key,value:JSON.stringify(values)})});if(!(await response.json()).success)throw new Error('计费初始化失败：'+key);
}
console.log('模型网关已就绪，仅监听 127.0.0.1:3011；注册已关闭。请到工作台「系统管理 → 模型管理」配置供应商。');
