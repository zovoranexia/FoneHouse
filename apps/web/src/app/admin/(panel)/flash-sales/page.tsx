import { Suspense } from 'react';
import { FlashSalesAdmin } from '@/components/admin/flash-sales';

export const metadata = { title: 'Flash sales' };

export default function Page() {
  return <Suspense><FlashSalesAdmin /></Suspense>;
}
