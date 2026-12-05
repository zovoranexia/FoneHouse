import { Suspense } from 'react';
import { ReviewsAdmin } from '@/components/admin/reviews-newsletter';

export const metadata = { title: 'Reviews' };

export default function Page() {
  return <Suspense><ReviewsAdmin /></Suspense>;
}
