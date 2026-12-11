import { syncActivities } from '../src/lib/activities/sync.ts';
const result=await syncActivities('cli');
console.log(JSON.stringify(result));
if(result.status==='error')process.exitCode=1;
