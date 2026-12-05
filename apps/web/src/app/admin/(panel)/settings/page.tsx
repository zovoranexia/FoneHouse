import { Suspense } from 'react';
import { SettingsAdmin } from '@/components/admin/settings';

export const metadata = { title: 'Store settings' };

export default function Page() {
  return <Suspense><SettingsAdmin /></Suspense>;
}
