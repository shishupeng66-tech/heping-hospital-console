import { Metadata } from 'next';
import SignInViewPage from '@/features/auth/components/sign-in-view';

export const metadata: Metadata = {
  title: '登录',
  description: '品牌部内部账号登录'
};

export default async function Page() {
  return <SignInViewPage />;
}
