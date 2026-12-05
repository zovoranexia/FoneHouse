import { Suspense } from 'react';
import { CategoriesAdmin } from '@/components/admin/categories';

export const metadata = { title: 'Categories' };

export default function Page() {
  return <Suspense><CategoriesAdmin /></Suspense>;
}
