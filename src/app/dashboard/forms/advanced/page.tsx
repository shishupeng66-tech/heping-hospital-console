import { requireUser } from '@/lib/auth/server';
import PageContainer from '@/components/layout/page-container';
import AdvancedFormPatterns from '@/features/forms/components/advanced-form-patterns';

export const metadata = {
  title: '高级表单'
};

export default async function Page() {
  await requireUser();

  return (
    <PageContainer
      pageTitle='高级表单示例'
      pageDescription='演示字段联动、异步校验、动态行、嵌套对象、跨字段校验及表单错误。'
    >
      <AdvancedFormPatterns />
    </PageContainer>
  );
}
