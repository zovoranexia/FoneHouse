import { Suspense } from 'react';
import { AnnouncementsAdmin } from '@/components/admin/announcements';

export const metadata = { title: 'Announcements' };

export default function Page() {
  return <Suspense><AnnouncementsAdmin /></Suspense>;
}
