import { Suspense } from 'react';
import { PaymentMethodsAdmin } from '@/components/admin/payment-methods';

export const metadata = { title: 'Payment methods' };

export default function Page() {
  return <Suspense><PaymentMethodsAdmin /></Suspense>;
}
