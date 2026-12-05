import { Suspense } from 'react';
import { BrandsAdmin } from '@/components/admin/brands';

export const metadata = { title: 'Brands' };

export default function Page() {
  return <Suspense><BrandsAdmin /></Suspense>;
}
