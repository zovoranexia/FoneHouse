import { Suspense } from 'react';
import { HeroAdmin } from '@/components/admin/hero';

export const metadata = { title: 'Hero slider' };

export default function Page() {
  return <Suspense><HeroAdmin /></Suspense>;
}
