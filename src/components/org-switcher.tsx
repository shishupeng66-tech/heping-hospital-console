'use client';
import { Icons } from '@/components/icons';
import { SidebarMenu, SidebarMenuItem, SidebarMenuButton } from '@/components/ui/sidebar';
import Link from 'next/link';
export function OrgSwitcher() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size='lg'
          render={<Link href='/dashboard/overview' aria-label='和平医院中控台首页' />}
        >
          <div className='bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg'>
            <Icons.galleryVerticalEnd className='size-4' />
          </div>
          <div className='grid text-left text-sm leading-tight'>
            <span className='truncate font-medium'>和平医院中控台</span>
            <span className='text-muted-foreground text-xs'>品牌部内部试点</span>
          </div>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
