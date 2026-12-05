import { Suspense } from 'react';
import { ReportsAdmin } from '@/components/admin/reports';

export const metadata = { title: 'Reports' };

export default function Page() {
  return <Suspense><ReportsAdmin /></Suspense>;
}
