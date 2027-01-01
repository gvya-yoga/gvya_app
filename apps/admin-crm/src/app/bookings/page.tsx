'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import type { PaginatedResponse } from '@gvya/shared-types';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  Banner,
  Button,
  EmptyState,
  ErrorState,
  InputField,
  LoadingState,
  Modal,
  PageHeader,
  PaginationControls,
  StatusBadge,
  SurfaceCard,
  controlClassName,
  toneForStatus,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime, humanizeEnum } from '@/lib/format';

interface BookingRow {
  id: string;
  status: string;
  bookedAtUtc: string;
  cancelledAtUtc: string | null;
  cancellationReason: string | null;
  isCountedTowardWeeklyLimit: boolean;
  user: { id: string; fullName: string; email: string | null; phone: string | null };
  session: {
    id: string;
    title?: string | null;
    startsAtUtc: string;
    mode: string;
    template: { title: string; category: string | null; level: string } | null;
    instructor: { id: string; fullName: string };
  };
  attendance: { status: string; source: string; notes: string | null } | null;
  userMembership: { id: string; status: string; plan: { name: string } };
}

export default function BookingsPage() {
  const { status: authStatus, profile } = useAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;

  const [data, setData] = useState<PaginatedResponse<BookingRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<BookingRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PaginatedResponse<BookingRow>>('/admin/bookings', {
        query: {
          page,
          limit,
          status: statusFilter || undefined,
          search: search || undefined,
        },
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load bookings.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const confirmCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/admin/bookings/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason.trim() || 'Cancelled by academy admin' },
      });
      setNotice('Booking cancelled as CANCELLED_BY_ACADEMY and weekly slot released.');
      setCancelTarget(null);
      setCancelReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel booking.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Reservations"
        title="Bookings"
        description="Inspect bookings across all sessions. Weekly 3-session quota and capacity constraints are enforced solely by PostgreSQL."
      />

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      <SurfaceCard className="mb-5 p-4">
        <form
          className="grid gap-3 md:grid-cols-[1fr_220px_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8D847A]" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search customer name, email, or class title..."
              className={`${controlClassName} pl-9`}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className={controlClassName}
            aria-label="Filter booking status"
          >
            <option value="">All booking statuses</option>
            <option value="CONFIRMED">Confirmed (Upcoming)</option>
            <option value="ATTENDED">Attended (Completed)</option>
            <option value="NO_SHOW">No Show</option>
            <option value="CANCELLED_BY_CUSTOMER">Cancelled by Customer</option>
            <option value="CANCELLED_BY_ACADEMY">Cancelled by Academy</option>
          </select>
          <Button type="submit">Apply</Button>
        </form>
      </SurfaceCard>

      {loading && !data ? (
        <LoadingState label="Loading bookings..." />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={load} />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          title="No bookings match your filters"
          description="Try clearing the search query or switching status."
        />
      ) : data ? (
        <SurfaceCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#ECE4D9] bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Session</th>
                  <th className="px-5 py-3 font-semibold">Membership</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Attendance</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE4D9]">
                {data.items.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FAF6F0]/60">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#1F1A17]">{b.user.fullName}</div>
                      <div className="text-xs text-[#8D847A]">{b.user.email || '—'}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-[#1F1A17]">
                        {b.session.title ?? b.session.template?.title ?? 'Yoga Class'}
                      </div>
                      <div className="text-xs text-[#6B6259]">
                        {formatDateTime(b.session.startsAtUtc)} • {b.session.instructor.fullName}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#6B6259]">
                      {b.userMembership.plan.name}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={toneForStatus(b.status)}>
                        {humanizeEnum(b.status)}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5">
                      {b.attendance ? (
                        <StatusBadge tone={toneForStatus(b.attendance.status)}>
                          {b.attendance.status}
                        </StatusBadge>
                      ) : (
                        <span className="text-xs text-[#8D847A]">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {b.status === 'CONFIRMED' ? (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            setCancelTarget(b);
                            setCancelReason('');
                          }}
                        >
                          Cancel
                        </Button>
                      ) : (
                        <span className="text-xs text-[#8D847A]">Closed</span>
                      )}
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

      <Modal
        open={cancelTarget !== null}
        title="Cancel Booking (Admin Override)"
        description="This action transitions the booking to CANCELLED_BY_ACADEMY, frees the weekly slot, and writes an audit event."
        onClose={() => setCancelTarget(null)}
      >
        {cancelTarget && (
          <form onSubmit={confirmCancel} className="space-y-4">
            <p className="text-sm text-[#1F1A17]">
              Cancel <strong>{cancelTarget.user.fullName}</strong>&apos;s booking for{' '}
              <strong>{cancelTarget.session.title ?? cancelTarget.session.template?.title ?? 'Yoga Class'}</strong>?
            </p>
            <InputField label="Reason (recorded in audit log)">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Academy cancellation reason"
                className={controlClassName}
              />
            </InputField>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
                Keep Booking
              </Button>
              <Button type="submit" variant="danger" loading={saving}>
                Confirm Cancellation
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </CrmShell>
  );
}
