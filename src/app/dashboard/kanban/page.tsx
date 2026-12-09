import { requireUser } from '@/lib/auth/server';
import KanbanViewPage from '@/features/kanban/components/kanban-view-page';

export const metadata = {
  title: '任务看板'
};

export default async function page() {
  await requireUser();

  return <KanbanViewPage />;
}
