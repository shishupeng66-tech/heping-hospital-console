import { requireUser } from '@/lib/auth/server';
import PageContainer from '@/components/layout/page-container';
import DemoForm from '@/components/forms/demo-form';

export const metadata = {
  title: '基础表单'
};

export default async function Page() {
  await requireUser();

  return (
    <PageContainer pageTitle='基础表单' pageDescription='包含各类字段的完整表单示例。'>
      <DemoForm />
    </PageContainer>
  );
}
