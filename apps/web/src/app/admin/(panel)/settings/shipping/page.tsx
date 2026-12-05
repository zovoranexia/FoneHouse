import { Suspense } from 'react';
import { ShippingAdmin } from '@/components/admin/settings';

export const metadata = { title: 'Shipping zones' };

export default function Page() {
  return <Suspense><ShippingAdmin /></Suspense>;
}
