'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Award,
  UserCog,
  CalendarDays,
  BookCheck,
  Clock,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import type { DashboardSummary } from '@gvya/shared-types';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  Button,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
  SurfaceCard,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime, humanizeEnum } from '@/lib/format';

export default function DashboardPage() {
  const { status: authStatus, profile } = useAuth();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllPlans, setShowAllPlans] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardSummary>('/admin/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const metricCards = data
    ? [
        { label: 'Registered Customers', value: data.metrics.totalCustomers, icon: Users, href: '/customers' },
        { label: 'Active Members', value: data.metrics.activeMembers, icon: Award, href: '/memberships' },
        { label: 'Active Instructors', value: data.metrics.activeInstructors, icon: UserCog, href: '/instructors' },
        { label: "Today's Sessions", value: data.metrics.todaysSessions, icon: Clock, href: '/sessions' },
        { label: 'Upcoming Sessions', value: data.metrics.upcomingSessions, icon: CalendarDays, href: '/sessions' },
        { label: 'Upcoming Bookings', value: data.metrics.upcomingBookings, icon: BookCheck, href: '/bookings' },
      ]
    : [];

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Academy Overview"
        title="Operations Dashboard"
        description={
          data
            ? `Live metrics computed from PostgreSQL in academy timezone ${data.timezone}.`
            : 'Real-time overview of Guinness Vijay Yoga Academy operations.'
        }
        actions={
          <Button variant="outline" size="sm" onClick={load} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      {loading && !data ? (
        <LoadingState label="Loading live dashboard metrics..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : data ? (
        <div className="space-y-7">
          {/* Operational Alerts */}
          {data.alerts.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {data.alerts.map((alert) => (
                <Link
                  key={alert.id}
                  href={alert.href}
                  className={`flex items-start gap-3 rounded-lg border p-4 transition-colors ${
                    alert.severity === 'critical'
                      ? 'border-[#EBC6C6] bg-[#FBECEB] hover:bg-[#F7E0DE]'
                      : alert.severity === 'warning'
                        ? 'border-[#EBD6AE] bg-[#FBF3E4] hover:bg-[#F7EBD3]'
                        : 'border-[#E8DFD3] bg-[#F5EFE6] hover:bg-[#EFE8DE]'
                  }`}
                >
                  <AlertTriangle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      alert.severity === 'critical'
                        ? 'text-[#A82020]'
                        : alert.severity === 'warning'
                          ? 'text-[#8A5A12]'
                          : 'text-[#6B6259]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#1F1A17]">{alert.title}</p>
                    <p className="mt-0.5 text-xs text-[#6B6259]">{alert.message}</p>
                  </div>
                  <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#8D847A]" />
                </Link>
              ))}
            </div>
          )}

          {/* Core KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {metricCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link key={card.label} href={card.href}>
                  <SurfaceCard className="p-5 transition-colors hover:border-[#D5C9B9]">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6B6259]">
                          {card.label}
                        </p>
                        <p className="font-editorial mt-2 text-3xl font-bold text-[#1F1A17]">
                          {card.value}
                        </p>
                      </div>
                      <div className="rounded-md bg-[#F4E4DD] p-2.5 text-[#8C2D19]">
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                  </SurfaceCard>
                </Link>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Attendance Overview */}
            <SurfaceCard className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">
                    Attendance Overview
                  </h2>
                  <p className="text-xs text-[#6B6259]">Recorded attendance totals by status</p>
                </div>
                <Link
                  href="/attendance"
                  className="text-xs font-semibold text-[#8C2D19] hover:underline"
                >
                  View all
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as const).map((st) => (
                  <div
                    key={st}
                    className="rounded-md border border-[#ECE4D9] bg-[#FAF6F0] p-3 text-center"
                  >
                    <p className="font-editorial text-2xl font-bold text-[#1F1A17]">
                      {data.attendanceOverview[st]}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B6259]">
                      {st}
                    </p>
                  </div>
                ))}
              </div>
            </SurfaceCard>

            {/* Membership Statistics */}
            <SurfaceCard className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">
                    Membership Statistics
                  </h2>
                  <p className="text-xs text-[#6B6259]">Active subscribers by plan and status</p>
                </div>
                <Link
                  href="/memberships"
                  className="text-xs font-semibold text-[#8C2D19] hover:underline"
                >
                  Manage
                </Link>
              </div>
              <div className="mb-4 flex flex-wrap gap-2">
                {Object.entries(data.membershipStats.byStatus).length === 0 ? (
                  <p className="text-xs text-[#8D847A]">No memberships recorded yet.</p>
                ) : (
                  Object.entries(data.membershipStats.byStatus).map(([st, count]) => (
                    <StatusBadge key={st} tone={st === 'ACTIVE' ? 'success' : 'default'}>
                      {humanizeEnum(st)}: {count}
                    </StatusBadge>
                  ))
                )}
              </div>
              {data.membershipStats.byPlan.length > 0 && (
                <>
                  <div className="divide-y divide-[#ECE4D9] border-t border-[#ECE4D9]">
                    {(showAllPlans
                      ? data.membershipStats.byPlan
                      : data.membershipStats.byPlan.slice(0, 3)
                    ).map((p) => (
                      <div key={p.planId} className="flex items-center justify-between py-2.5 text-sm">
                        <span className="text-[#1F1A17]">{p.planName}</span>
                        <span className="font-semibold text-[#8C2D19]">{p.activeCount} active</span>
                      </div>
                    ))}
                  </div>
                  {data.membershipStats.byPlan.length > 3 && (
                    <div className="mt-3 border-t border-[#ECE4D9] pt-3">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full"
                        onClick={() => setShowAllPlans((prev) => !prev)}
                      >
                        {showAllPlans
                          ? 'Show less'
                          : `View all (${data.membershipStats.byPlan.length - 3} more)`}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </SurfaceCard>
          </div>

          {/* Recent Academy Activity */}
          <SurfaceCard>
            <div className="flex items-center justify-between border-b border-[#ECE4D9] px-6 py-4">
              <div>
                <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">
                  Recent Academy Activity
                </h2>
                <p className="text-xs text-[#6B6259]">
                  Latest append-only entries from <code>audit_events</code>
                </p>
              </div>
              <Link
                href="/audit-logs"
                className="text-xs font-semibold text-[#8C2D19] hover:underline"
              >
                Full audit log
              </Link>
            </div>
            {data.recentActivity.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-[#8D847A]">
                No audit events recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Action</th>
                      <th className="px-6 py-3 font-semibold">Entity</th>
                      <th className="px-6 py-3 font-semibold">Actor</th>
                      <th className="px-6 py-3 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE4D9]">
                    {data.recentActivity.map((ev) => (
                      <tr key={ev.id} className="hover:bg-[#FAF6F0]/60">
                        <td className="px-6 py-3 font-medium text-[#1F1A17]">
                          {humanizeEnum(ev.action)}
                        </td>
                        <td className="px-6 py-3 text-[#6B6259]">
                          {humanizeEnum(ev.entityType)}
                        </td>
                        <td className="px-6 py-3 text-[#6B6259]">
                          {ev.actorName || ev.actorRole}
                        </td>
                        <td className="px-6 py-3 text-xs text-[#8D847A]">
                          {formatDateTime(ev.createdAtUtc, data.timezone)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : null}
    </CrmShell>
  );
}
