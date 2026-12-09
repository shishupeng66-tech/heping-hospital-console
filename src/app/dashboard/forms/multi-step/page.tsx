import { requireUser } from '@/lib/auth/server';
import PageContainer from '@/components/layout/page-container';
import FormsShowcasePage from '@/features/forms/components/forms-showcase-page';

export const metadata = {
  title: '分步表单'
};

export default async function Page() {
  await requireUser();

  return (
    <PageContainer pageTitle='分步表单' pageDescription='分步向导式表单示例。'>
      <FormsShowcasePage />
    </PageContainer>
  );
}
