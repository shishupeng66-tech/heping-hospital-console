import { requireUser } from '@/lib/auth/server';
import PageContainer from '@/components/layout/page-container';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PasswordForm } from '@/features/auth/components/password-form';
export default async function ProfileViewPage() {
  const { user } = await requireUser();
  return (
    <PageContainer pageTitle='个人资料' pageDescription={`${user.name} · ${user.username}`}>
      <Card className='max-w-lg'>
        <CardHeader>
          <CardTitle>修改密码</CardTitle>
        </CardHeader>
        <CardContent>
          <PasswordForm />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
