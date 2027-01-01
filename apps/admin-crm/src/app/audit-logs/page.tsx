'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PaginatedResponse } from '@gvya/shared-types';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  PaginationControls,
  SurfaceCard,
  controlClassName,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime, humanizeEnum } from '@/lib/format';

interface AuditRow {
  id: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadataJson: Record<string, unknown>;
  createdAtUtc: string;
  requestId: string | null;
}

export default function AuditLogsPage() {
  const { status: authStatus, profile } = useAuth();
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedResponse<AuditRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PaginatedResponse<AuditRow>>('/admin/audit-events', {
        query: { page, limit: 25, entityType: entityType || undefined },
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, entityType]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Compliance"
        title="Audit Logs"
        description="Append-only record of sensitive administrative, booking, membership, and configuration events."
      />

      <div className="mb-4 flex justify-end">
        <select
          value={entityType}
          onChange={(e) => {
            setPage(1);
            setEntityType(e.target.value);
          }}
          className={`${controlClassName} w-auto`}
        >
          <option value="">All entities</option>
          <option value="USER">User</option>
          <option value="INSTRUCTOR">Instructor</option>
          <option value="CLASS_SESSION">Class Session</option>
          <option value="BOOKING">Booking</option>
          <option value="USER_MEMBERSHIP">Membership</option>
          <option value="MEMBERSHIP_PLAN">Membership Plan</option>
          <option value="ANNOUNCEMENT">Announcement</option>
          <option value="ACADEMY_CONFIG">Academy Config</option>
        </select>
      </div>

      {loading && !data ? (
        <LoadingState label="Loading audit log..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : data && data.items.length === 0 ? (
        <EmptyState title="No audit events" description="Actions recorded by the backend will appear here." />
      ) : data ? (
        <SurfaceCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ECE4D9] bg-[#FAF6F0] uppercase tracking-[0.06em] text-[#6B6259]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                  <th className="px-4 py-3 font-semibold">Entity</th>
                  <th className="px-4 py-3 font-semibold">Actor Role</th>
                  <th className="px-4 py-3 font-semibold">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE4D9]">
                {data.items.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2.5 text-[#8D847A] whitespace-nowrap">
                      {formatDateTime(ev.createdAtUtc)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#1F1A17]">
                      {humanizeEnum(ev.action)}
                    </td>
                    <td className="px-4 py-2.5 text-[#6B6259]">
                      {humanizeEnum(ev.entityType)}
                    </td>
                    <td className="px-4 py-2.5 text-[#6B6259]">{ev.actorRole}</td>
                    <td className="px-4 py-2.5 max-w-xs truncate font-mono text-[11px] text-[#6B6259]">
                      {JSON.stringify(ev.metadataJson)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={data.pagination.page}
            limit={data.pagination.limit}
            total={data.pagination.total}
            onPageChange={setPage}
          />
        </SurfaceCard>
      ) : null}
    </CrmShell>
  );
}
