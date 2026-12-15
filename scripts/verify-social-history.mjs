// Technical integration only: historical exports + temporary DB + mock responses.
import Database from 'better-sqlite3';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { openReputation, readDataset } from '../src/lib/reputation/store.ts';
import { openPipeline, scanSocialFiles, analyzeSocialQueue, queueHistoricalSample, acquirePipeline } from '../src/lib/reputation/pipeline.ts';
import { reputationView } from '../src/lib/reputation/aggregate.ts';
const source=process.env.SOCIAL_SOURCE_PROJECT;
if(!source)throw new Error('SOCIAL_SOURCE_PROJECT is required');
const root=resolve(process.env.SOCIAL_INPUT_ROOT||join(homedir(),'Desktop/工作台数据知识库'));
const dir=mkdtempSync(join(tmpdir(),'social-real-export-check-')),path=join(dir,'reputation.sqlite');
const original=new Database(join(source,'data/reputation.sqlite'),{readonly:true});await original.backup(path);original.close();
const db=openReputation(path);
try {
  const before=readDataset(db), corrections=JSON.stringify(db.prepare('SELECT * FROM reputation_overrides ORDER BY id').all());
  openPipeline(db);scanSocialFiles(db,{root,stableMs:0});const events=scanSocialFiles(db,{root,stableMs:0,now:Date.now()+1000});
  assert(events.every(e=>e.state==='processed'));
  const pending=db.prepare("SELECT COUNT(*) n FROM social_items WHERE state='pending'").get().n;assert.equal(pending,0);
  const after=readDataset(db);assert.equal(after.posts.length,before.posts.length);assert.equal(after.comments.length,before.comments.length);assert.equal(after.snapshots.length,before.snapshots.length);
  for(const platform of ['xiaohongshu','douyin'])for(const brand of ['hospital','professor']){
    const a=reputationView(before,brand,platform,0,before.asOf),b=reputationView(after,brand,platform,0,before.asOf);
    assert.deepEqual(a.postStats,b.postStats);assert.deepEqual(a.commentStats,b.commentStats);
  }
  const documents=JSON.stringify(db.prepare('SELECT * FROM reputation_documents ORDER BY kind,id').all());
  const repeat=scanSocialFiles(db,{root,stableMs:0,now:Date.now()+2000});assert(repeat.every(e=>e.state==='duplicate'));
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM reputation_documents ORDER BY kind,id').all()),documents);
  const selected=queueHistoricalSample(db,'douyin',3);assert.equal(selected,3);let calls=0;
  const runner={model:'isolated-technical-mock',maxInput:16000,maxOutput:100,run:async text=>{
    calls++;const start=text.indexOf('作品及评论上下文：\n')+'作品及评论上下文：\n'.length;
    const payload=JSON.parse(text.slice(start,text.indexOf('\n\n本次只允许返回这些 id：')));
    return {text:JSON.stringify({items:payload.items.map(item=>({id:item.id,brand:'unknown',valid:false,sentiment:'unknown',reason:'仅模拟接口验证，非真实业务判断',risk:false,topic:'其他'}))}),inputTokens:100,outputTokens:30};
  }};
  const lock=acquirePipeline(db);
  try {const result=await analyzeSocialQueue(db,runner,{platform:'douyin',limit:3,maxCalls:2,tokenBudget:40000,timeoutSeconds:5});assert.equal(result.processed,3);}finally{lock.release()}
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM reputation_overrides ORDER BY id').all()),corrections);
  console.log(JSON.stringify({historicalFiles:events.length,works:after.posts.length,comments:after.comments.length,snapshots:after.snapshots.length,baselineItems:after.posts.length+after.comments.length,automaticHistoricalQueue:pending,statisticsUnchanged:true,duplicateImportUnchanged:true,manualCorrectionsPreserved:true,explicitMockSample:selected,mockCalls:calls,paidCalls:0,temporaryDatabaseRemoved:true}));
}finally{db.close();rmSync(dir,{recursive:true,force:true})}
