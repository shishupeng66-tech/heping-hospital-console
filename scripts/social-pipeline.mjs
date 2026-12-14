// Explicit foreground worker. No OS scheduler is installed by this script.
import { resolve, dirname, join, relative, isAbsolute } from 'node:path';
import { realpathSync, existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { parseEnv } from 'node:util';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { openReputation } from '../src/lib/reputation/store.ts';
import { openPipeline, scanSocialFiles, analyzeSocialQueue, acquirePipeline, resumeSocial, socialStatus, exportTrackingTasks, queueHistoricalSample } from '../src/lib/reputation/pipeline.ts';

const args=process.argv.slice(2).filter(a=>a!=='--');
const command=args[0]&&!args[0].startsWith('--')?args.shift():'once';
const bools=new Set(['live','confirm-paid','allow-formal','acknowledge','retry-failed','retry-uncertain','retry-files','sample-existing']);
const allowed=new Set([...bools,'db','root','tasks-dir','platform','limit','max-calls','token-budget','settle-seconds','interval-seconds','new-author-mode']);
const flags={};
for(let i=0;i<args.length;i++) {
  const name=args[i].replace(/^--/,'');
  if(!args[i].startsWith('--')||!allowed.has(name)||name in flags) throw new Error('未知或重复的命令参数');
  flags[name]=bools.has(name)?true:args[++i];
  if(flags[name]===undefined)throw new Error('参数缺少值');
}
function number(name,fallback,min,max) {
  const value=Number(flags[name]??fallback);
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error(`参数 ${name} 超出允许范围`);
  return value;
}
function physical(path) {
  const full=resolve(path);if(existsSync(full))return realpathSync(full);
  return join(physical(dirname(full)),full.slice(dirname(full).length+1));
}
let db,lock,heartbeat;
const stop=new AbortController();
process.once('SIGINT',()=>stop.abort());process.once('SIGTERM',()=>stop.abort());
try {
  if(!['once','scan','watch','status','resume','export'].includes(command))throw new Error('命令只支持 once/scan/watch/status/resume/export');
  if(!flags.db||!isAbsolute(flags.db))throw new Error('必须显式指定隔离数据库绝对路径 --db；不默认写正式库');
  const canonical=dirname(execFileSync('git',['rev-parse','--path-format=absolute','--git-common-dir'],{encoding:'utf8'}).trim());
  const path=physical(flags.db), formalData=physical(join(canonical,'data'));
  if((path===formalData||(!relative(formalData,path).startsWith('..')&&!isAbsolute(relative(formalData,path))))&&!flags['allow-formal'])throw new Error('已阻止写入正式data目录；正式上线需另行授权及 --allow-formal');
  const platform=flags.platform==='all'?undefined:flags.platform;
  if(platform&&!['xiaohongshu','douyin'].includes(platform))throw new Error('平台只支持 xiaohongshu/douyin/all');
  const root=resolve(flags.root||join(homedir(),'Desktop/工作台数据知识库'));
  const newAuthorMode=flags['new-author-mode']||'ai-assessed';
  if(!['confirmed-only','ai-assessed'].includes(newAuthorMode))throw new Error('参数 new-author-mode 无效');
  const tasksDir=resolve(flags['tasks-dir']||join(dirname(path),'social-tasks'));
  const stableMs=number('settle-seconds',10,0,120)*1000;
  const interval=number('interval-seconds',30,10,3600)*1000;
  const limits={platform,limit:number('limit',5,1,200),maxCalls:number('max-calls',1,1,50),tokenBudget:number('token-budget',16000,1,1000000),timeoutSeconds:60,signal:stop.signal};
  if(flags.live&&(!flags['confirm-paid']||!flags.platform||!flags.limit||!flags['max-calls']||!flags['token-budget']))throw new Error('真实调用需显式 --confirm-paid、--platform、--limit、--max-calls、--token-budget');
  if(flags.live&&!['once','watch'].includes(command))throw new Error('此命令不需要模型调用');
  if(flags['sample-existing']&&(!flags.live||command!=='once'||flags['allow-formal']||!platform||limits.limit>10))throw new Error('历史小样本仅允许隔离库、once真实测试且最多10条');
  db=openReputation(path);openPipeline(db);
  if(command==='status')console.log(JSON.stringify(socialStatus(db),null,2));
  else {
    lock=acquirePipeline(db);
    heartbeat=setInterval(()=>{try{lock?.heartbeat()}catch{stop.abort()}},30000);heartbeat.unref();
    if(command==='resume') {
      if(!flags.acknowledge)throw new Error('请先核对失败原因及费用，再使用 --acknowledge 恢复');
      resumeSocial(db,{retryFailed:!!flags['retry-failed'],retryUncertain:!!flags['retry-uncertain']});
      console.log(JSON.stringify({state:'resumed',status:socialStatus(db)}));
    } else if(command==='export')console.log(JSON.stringify(exportTrackingTasks(db,tasksDir)));
    else {
      do {
        let events=scanSocialFiles(db,{root,platform,stableMs,retryFiles:!!flags['retry-files'],newAuthorMode});
        if(command!=='watch'&&events.some(e=>e.state==='waiting-stable')) {
          await delay(stableMs+50,undefined,{signal:stop.signal});
          events=scanSocialFiles(db,{root,platform,stableMs,retryFiles:!!flags['retry-files'],newAuthorMode});
        }
        let job={state:'import-only-no-model-calls'};
        lock.heartbeat();
        if(flags.live) {
          if(flags['sample-existing'])queueHistoricalSample(db,platform,limits.limit);
          // Only these server-only model settings are read; no supplier key is loaded here.
          const envPath=join(canonical,'.env.local');
          if(existsSync(envPath)) {
            const env=parseEnv(readFileSync(envPath,'utf8'));
            for(const key of ['MODELS_DATABASE_PATH','MODELS_SECRET_PATH','MODELS_GATEWAY_URL'])if(env[key])process.env[key]=key==='MODELS_GATEWAY_URL'?env[key]:resolve(canonical,env[key]);
          }
          process.env.MODELS_DATABASE_PATH ||= join(canonical,'data/models.sqlite');
          process.env.MODELS_SECRET_PATH ||= join(canonical,'data/gateway-secrets.json');
          try {
            const {modelStore}=await import('../src/lib/models/store.ts');
            const {prepareInvocation}=await import('../src/lib/models/invoke.ts');
            const {generateText}=await import('ai');
            const {ModelError}=await import('../src/lib/models/gateway.ts');
            const policy=modelStore().getPolicy('reputation-analysis');
            const runner={model:policy.model,maxInput:policy.maxInput,maxOutput:policy.maxOutput,run:async(text,signal)=>{
              const call=await prepareInvocation('social-pipeline','reputation-analysis',[{role:'user',content:text}],signal,policy);
              try {
                const result=await generateText(call.options);
                await call.finish('success',result.usage.inputTokens,result.usage.outputTokens);
                return {text:result.text,inputTokens:result.usage.inputTokens,outputTokens:result.usage.outputTokens};
              } catch(error) {
                await call.finish(signal.aborted?'aborted':'error');
                throw new ModelError(error?.statusCode??503,'自动调用失败，原始供应商错误不输出');
              }
            }};
            job=await analyzeSocialQueue(db,runner,{...limits,timeoutSeconds:policy.timeout});
          } catch {
            db.prepare("INSERT INTO social_control VALUES('paused',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value").run(JSON.stringify({code:'model-policy-or-gateway-unavailable',at:new Date().toISOString()}));
            job={state:'paused',reason:'模型配置或网关不可用，未自动重试'};
          }
        }
        const tracking=exportTrackingTasks(db,tasksDir);
        console.log(JSON.stringify({at:new Date().toISOString(),events,job,tracking,status:socialStatus(db)}));
        if(command!=='watch'||stop.signal.aborted)break;
        await delay(interval,undefined,{signal:stop.signal});
      }while(!stop.signal.aborted);
    }
  }
} catch(error) {
  if(!stop.signal.aborted){console.error(error instanceof Error&&/^(必须|已阻止|参数|未知|平台|真实调用|请先|命令|此命令|另一个|数据根目录|历史|已有|处理锁)/.test(error.message)?error.message:'自动处理停止；请检查配置或处理记录。未自动重试。');process.exitCode=1;}
}finally{if(heartbeat)clearInterval(heartbeat);lock?.release();db?.close();}
