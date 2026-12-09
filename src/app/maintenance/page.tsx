import { MaintenanceState } from '@/components/status-states';

export const metadata = {
  title: '系统维护中'
};

// Point your maintenance switch here (for example a redirect in proxy.ts behind an env flag).
export default function MaintenancePage() {
  return (
    <main className='flex min-h-dvh items-center justify-center p-6'>
      <MaintenanceState />
    </main>
  );
}
