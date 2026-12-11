import { syncActivities } from './sync.ts';
const globalScheduler = globalThis as typeof globalThis & {
  hospitalActivityTimer?: ReturnType<typeof setInterval>;
};
const tick = () => {
  void syncActivities('automatic').catch(() => {
    /* Never log upstream requests or authorization headers. */
  });
};
export function startActivityScheduler() {
  if (
    globalScheduler.hospitalActivityTimer ||
    process.env.ACTIVITY_AUTO_SYNC === 'false' ||
    process.env.NEXT_PHASE === 'phase-production-build'
  )
    return;

  globalScheduler.hospitalActivityTimer = setInterval(tick, 60000);
  globalScheduler.hospitalActivityTimer.unref();
  tick();
}
