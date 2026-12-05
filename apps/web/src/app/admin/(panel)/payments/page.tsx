import { Suspense } from 'react';
import { OrdersList } from '@/components/admin/orders-list';

export const metadata = { title: 'Payment review' };

export default function Page() {
  return <Suspense><OrdersList pinnedStatus="PAYMENT_UNDER_REVIEW" /></Suspense>;
}
