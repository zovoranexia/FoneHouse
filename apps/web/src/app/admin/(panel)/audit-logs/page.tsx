import { Suspense } from 'react';
import { AuditLogsAdmin } from '@/components/admin/audit-logs';

export const metadata = { title: 'Audit log' };

export default function Page() {
  return <Suspense><AuditLogsAdmin /></Suspense>;
}
