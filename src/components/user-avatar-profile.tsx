import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
interface UserAvatarProfileProps {
  className?: string;
  showInfo?: boolean;
  user: { image?: string | null; name: string; username?: string | null } | null;
}
export function UserAvatarProfile({ className, showInfo = false, user }: UserAvatarProfileProps) {
  return (
    <div className='flex items-center gap-2'>
      <Avatar className={className}>
        <AvatarImage src={user?.image || ''} alt={user?.name || ''} />
        <AvatarFallback className='bg-muted text-muted-foreground rounded-lg text-xs font-medium'>
          {user?.name.slice(0, 2) || '员工'}
        </AvatarFallback>
      </Avatar>
      {showInfo && (
        <div className='grid flex-1 text-left text-sm leading-tight'>
          <span className='truncate font-medium'>{user?.name}</span>
          <span className='text-muted-foreground truncate text-xs'>{user?.username}</span>
        </div>
      )}
    </div>
  );
}
