import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { localAuth } from '@/lib/auth';
import { getIdentity } from '@/lib/auth/access';
import { PasswordForm } from '@/features/auth/components/password-form';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
export default async function Page() {
  let identity;
  try {
    identity = await getIdentity(localAuth, await headers(), true);
  } catch {
    redirect('/auth/sign-in');
  }
  return (
    <div className='flex min-h-screen items-center justify-center p-4'>
      <Card className='w-full max-w-md'>
        <CardHeader>
          <CardTitle>修改密码</CardTitle>
        </CardHeader>
        <CardContent>
          <PasswordForm forced={!!identity.user.mustChangePassword} />
        </CardContent>
      </Card>
    </div>
  );
}
