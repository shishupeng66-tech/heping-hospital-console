'use client';
import { useMemo } from 'react';
import { authClient } from '@/lib/auth-client';
import type { NavGroup, NavItem } from '@/types';
export function useFilteredNavItems(items: NavItem[]) {
  const { data } = authClient.useSession();
  const role = data?.user.role;
  return useMemo(() => {
    const visible = (item: NavItem) =>
      !item.access ||
      ((!item.access.role || item.access.role === role) &&
        !item.access.requireOrg &&
        !item.access.plan &&
        !item.access.feature &&
        !item.access.permission);
    const filter = (list: NavItem[]): NavItem[] =>
      list
        .filter(visible)
        .map((item) => ({ ...item, items: item.items ? filter(item.items) : undefined }));
    return filter(items);
  }, [items, role]);
}
export function useFilteredNavGroups(groups: NavGroup[]) {
  const items = useFilteredNavItems(useMemo(() => groups.flatMap((g) => g.items), [groups]));
  return useMemo(
    () =>
      groups
        .map((g) => ({
          ...g,
          items: items.filter((i) =>
            g.items.some((original) => original.url === i.url && original.title === i.title)
          )
        }))
        .filter((g) => g.items.length),
    [groups, items]
  );
}
