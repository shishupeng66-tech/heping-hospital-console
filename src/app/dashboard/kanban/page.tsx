import { requireUser } from '@/lib/auth/server';
import KanbanViewPage from '@/features/kanban/components/kanban-view-page';

export const metadata = {
  title: 'Dashboard : Kanban view'
};

export default async function page() {
  await requireUser();

  return <KanbanViewPage />;
}
