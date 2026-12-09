'use client';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
export function UserNav() {
  return (
    <Button
      variant='ghost'
      onClick={async () => {
        await authClient.signOut();
        window.location.assign('/auth/sign-in');
      }}
    >
      退出登录
    </Button>
  );
}
