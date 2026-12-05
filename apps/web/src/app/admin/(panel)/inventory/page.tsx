import { Suspense } from 'react';
import { InventoryAdmin } from '@/components/admin/inventory';

export const metadata = { title: 'Inventory' };

export default function Page() {
  return <Suspense><InventoryAdmin /></Suspense>;
}
