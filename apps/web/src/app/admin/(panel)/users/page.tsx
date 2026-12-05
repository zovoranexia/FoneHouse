import { Suspense } from 'react';
import { UsersAdmin } from '@/components/admin/users';

export const metadata = { title: 'Users' };

export default function Page() {
  return <Suspense><UsersAdmin /></Suspense>;
}
