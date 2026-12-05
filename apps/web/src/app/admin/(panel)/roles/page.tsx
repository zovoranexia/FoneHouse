import { Suspense } from 'react';
import { RolesAdmin } from '@/components/admin/roles';

export const metadata = { title: 'Roles & permissions' };

export default function Page() {
  return <Suspense><RolesAdmin /></Suspense>;
}
