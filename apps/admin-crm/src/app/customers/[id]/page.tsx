'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  Banner,
  Button,
  ErrorState,
  InputField,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  controlClassName,
  toneForStatus,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDate, formatDateTime, humanizeEnum } from '@/lib/format';

interface CustomerDetail {
  user: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    role: string;
    status: string;
    preferredDisplayTimezone: string | null;
    createdAtUtc: string;
  };
  summary: {
    activeMembershipsCount: number;
    totalBookings: number;
    attendedCount: number;
  };
  memberships: Array<{
    id: string;
    status: string;
    validFromUtc: string;
    validToUtc: string;
    creditBalance: number | null;
    plan: { name: string; totalCredits: number | null };
  }>;
  bookings: Array<{
    id: string;
    status: string;
    bookedAtUtc: string;
    session: {
      id: string;
      title?: string | null;
      startsAtUtc: string;
      mode: string;
      template: { title: string } | null;
      instructor: { fullName: string };
    };
    attendance: { status: string; source: string; markedAtUtc: string } | null;
  }>;
  attendanceHistory: Array<{
    bookingId: string;
    sessionTitle: string;
    sessionStartsAtUtc: string;
    status: string;
    source: string;
    notes: string | null;
    markedAtUtc: string;
  }>;
}

export default function CustomerDetailPage() {
  const { status: authStatus, profile } = useAuth();
  const params = useParams<{ id: string }>();
  const userId = params.id;

  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [timezone, setTimezone] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CustomerDetail>(`/admin/users/${userId}`);
      setDetail(res);
      setFullName(res.user.fullName);
      setPhone(res.user.phone || '');
      setTimezone(res.user.preferredDisplayTimezone || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer profile.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          ...(timezone.trim() ? { preferredDisplayTimezone: timezone.trim() } : {}),
        },
      });
      setEditOpen(false);
      setNotice('Customer profile updated and recorded in audit log.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!detail) return;
    const nextStatus = detail.user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiRequest(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          reason: `${nextStatus === 'SUSPENDED' ? 'Suspended' : 'Reactivated'} from customer detail view`,
        },
      });
      setNotice(`Account status changed to ${nextStatus}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  return (
    <CrmShell adminOnly>
      <Link
        href="/customers"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B6259] hover:text-[#8C2D19]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Customers
      </Link>

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {loading && !detail ? (
        <LoadingState label="Loading customer details..." />
      ) : !detail ? (
        <ErrorState message={error || 'Customer not found.'} onRetry={load} />
      ) : (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Customer Profile"
            title={detail.user.fullName}
            description={`${detail.user.email || 'No email'} • Joined ${formatDate(detail.user.createdAtUtc)}`}
            actions={
              <>
                <StatusBadge tone={toneForStatus(detail.user.status)}>
                  {detail.user.status}
                </StatusBadge>
                <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                  Edit Profile
                </Button>
                {detail.user.status !== 'DELETED' && (
                  <Button
                    variant={detail.user.status === 'ACTIVE' ? 'danger' : 'primary'}
                    size="sm"
                    onClick={handleToggleStatus}
                  >
                    {detail.user.status === 'ACTIVE' ? 'Suspend Account' : 'Reactivate'}
                  </Button>
                )}
              </>
            }
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <SurfaceCard className="p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6B6259]">
                Active Memberships
              </p>
              <p className="font-editorial mt-1.5 text-3xl font-bold text-[#1F1A17]">
                {detail.summary.activeMembershipsCount}
              </p>
            </SurfaceCard>
            <SurfaceCard className="p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6B6259]">
                Total Bookings
              </p>
              <p className="font-editorial mt-1.5 text-3xl font-bold text-[#1F1A17]">
                {detail.summary.totalBookings}
              </p>
            </SurfaceCard>
            <SurfaceCard className="p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6B6259]">
                Attended Classes
              </p>
              <p className="font-editorial mt-1.5 text-3xl font-bold text-[#1F1A17]">
                {detail.summary.attendedCount}
              </p>
            </SurfaceCard>
          </div>

          {/* Profile Info & Memberships */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SurfaceCard className="p-6">
              <h2 className="font-editorial mb-4 text-xl font-bold text-[#1F1A17]">
                Profile Information
              </h2>
              <dl className="divide-y divide-[#ECE4D9] text-sm">
                <div className="flex justify-between py-2.5">
                  <dt className="text-[#6B6259]">Full Name</dt>
                  <dd className="font-medium text-[#1F1A17]">{detail.user.fullName}</dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-[#6B6259]">Email</dt>
                  <dd className="text-[#1F1A17]">{detail.user.email || '—'}</dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-[#6B6259]">Phone</dt>
                  <dd className="text-[#1F1A17]">{detail.user.phone || '—'}</dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-[#6B6259]">Display Timezone</dt>
                  <dd className="text-[#1F1A17]">
                    {detail.user.preferredDisplayTimezone || 'Academy Default'}
                  </dd>
                </div>
              </dl>
            </SurfaceCard>

            <SurfaceCard className="p-6">
              <h2 className="font-editorial mb-4 text-xl font-bold text-[#1F1A17]">
                Memberships
              </h2>
              {detail.memberships.length === 0 ? (
                <p className="text-sm text-[#8D847A]">No memberships assigned.</p>
              ) : (
                <div className="space-y-3">
                  {detail.memberships.map((m) => (
                    <Link
                      key={m.id}
                      href={`/memberships?selected=${m.id}`}
                      className="block rounded-md border border-[#ECE4D9] bg-[#FAF6F0] p-3.5 transition-colors hover:border-[#D5C9B9]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1F1A17]">{m.plan.name}</span>
                        <StatusBadge tone={toneForStatus(m.status)}>{m.status}</StatusBadge>
                      </div>
                      <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-[#6B6259]">
                        <span>
                          {formatDate(m.validFromUtc)} – {formatDate(m.validToUtc)}
                        </span>
                        <span>
                          {m.creditBalance === null
                            ? 'Unlimited (weekly cap)'
                            : `${m.creditBalance} credits left`}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>

          {/* Booking History */}
          <SurfaceCard className="overflow-hidden">
            <div className="border-b border-[#ECE4D9] px-6 py-4">
              <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">Booking History</h2>
            </div>
            {detail.bookings.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-[#8D847A]">No bookings yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Class</th>
                      <th className="px-5 py-3 font-semibold">Instructor</th>
                      <th className="px-5 py-3 font-semibold">Session Time</th>
                      <th className="px-5 py-3 font-semibold">Booking Status</th>
                      <th className="px-5 py-3 font-semibold">Attendance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE4D9]">
                    {detail.bookings.map((b) => (
                      <tr key={b.id}>
                        <td className="px-5 py-3 font-medium text-[#1F1A17]">
                          {b.session.title ?? b.session.template?.title ?? 'Yoga Class'}
                        </td>
                        <td className="px-5 py-3 text-[#6B6259]">
                          {b.session.instructor.fullName}
                        </td>
                        <td className="px-5 py-3 text-xs text-[#6B6259]">
                          {formatDateTime(b.session.startsAtUtc)}
                        </td>
                        <td className="px-5 py-3">
                          <StatusBadge tone={toneForStatus(b.status)}>
                            {humanizeEnum(b.status)}
                          </StatusBadge>
                        </td>
                        <td className="px-5 py-3">
                          {b.attendance ? (
                            <StatusBadge tone={toneForStatus(b.attendance.status)}>
                              {b.attendance.status}
                            </StatusBadge>
                          ) : (
                            <span className="text-xs text-[#8D847A]">Unmarked</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>

          <Modal
            open={editOpen}
            title="Edit Customer Profile"
            description="Only permitted profile fields can be edited. All edits are audited."
            onClose={() => setEditOpen(false)}
          >
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <InputField label="Full Name">
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
              <InputField label="Phone">
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
              <InputField label="Preferred Display Timezone" hint="Valid IANA identifier (e.g. Asia/Kolkata)">
                <input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="Asia/Kolkata"
                  className={controlClassName}
                />
              </InputField>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  Save Changes
                </Button>
              </div>
            </form>
          </Modal>
        </div>
      )}
    </CrmShell>
  );
}
