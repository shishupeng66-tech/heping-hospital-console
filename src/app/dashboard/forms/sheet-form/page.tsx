import { requireUser } from '@/lib/auth/server';
import PageContainer from '@/components/layout/page-container';
import SheetFormDemo from '@/features/forms/components/sheet-form-demo';

export const metadata = {
  title: '抽屉表单'
};

export default async function Page() {
  await requireUser();

  return (
    <PageContainer
      pageTitle='抽屉与弹窗表单'
      pageDescription='演示抽屉、弹窗及外置提交按钮的表单用法。'
    >
      <SheetFormDemo />
    </PageContainer>
  );
}
