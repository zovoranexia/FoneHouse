import { Suspense } from 'react';
import { CouponsAdmin } from '@/components/admin/coupons';

export const metadata = { title: 'Coupons' };

export default function Page() {
  return <Suspense><CouponsAdmin /></Suspense>;
}
