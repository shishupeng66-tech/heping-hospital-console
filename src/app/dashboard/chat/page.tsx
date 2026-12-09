import { requireUser } from '@/lib/auth/server';
import ChatViewPage from '@/features/chat/components/chat-view-page';

export const metadata = {
  title: '消息'
};

export default async function Page() {
  await requireUser();

  return <ChatViewPage />;
}
