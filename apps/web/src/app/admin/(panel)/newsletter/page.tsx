import { Suspense } from 'react';
import { NewsletterAdmin } from '@/components/admin/reviews-newsletter';

export const metadata = { title: 'Newsletter' };

export default function Page() {
  return <Suspense><NewsletterAdmin /></Suspense>;
}
