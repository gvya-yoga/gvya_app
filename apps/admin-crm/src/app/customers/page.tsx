'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import type { PaginatedResponse, UserStatus } from '@gvya/shared-types';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  Banner,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  PaginationControls,
  StatusBadge,
  SurfaceCard,
  controlClassName,
  toneForStatus,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDate, humanizeEnum } from '@/lib/format';

interface CustomerRow {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  status: UserStatus;
  createdAtUtc: string;
  activeBookingsCount: number;
  latestMembership: {
    id: string;
    status: string;
    validToUtc: string;
    plan: { id: string; name: string; code: string };
  } | null;
}

export default function CustomersPage() {
  const { status: authStatus, profile } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [membershipFilter, setMembershipFilter] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;

  const [data, setData] = useState<PaginatedResponse<CustomerRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PaginatedResponse<CustomerRow>>('/admin/users', {
        query: {
          role: 'CUSTOMER',
          page,
          limit,
          search: search || undefined,
          status: statusFilter || undefined,
          membershipStatus: membershipFilter || undefined,
        },
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, membershipFilter]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const toggleStatus = async (c: CustomerRow) => {
    const nextStatus = c.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiRequest(`/admin/users/${c.id}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          reason: `${nextStatus === 'SUSPENDED' ? 'Suspended' : 'Reactivated'} via Admin CRM`,
        },
      });
      setNotice(`${c.fullName} is now ${nextStatus.toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update customer status.');
    }
  };

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Directory"
        title="Customers"
        description="Search registered students by name, email, or phone. Records are never permanently deleted."
      />

      {notice && (
        <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      <SurfaceCard className="mb-5 p-4">
        <form
          className="grid gap-3 md:grid-cols-[1fr_180px_180px_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8D847A]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, or phone..."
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
            aria-label="Filter by account status"
          >
            <option value="">All account statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <select
            value={membershipFilter}
            onChange={(e) => {
              setPage(1);
              setMembershipFilter(e.target.value);
            }}
            className={controlClassName}
            aria-label="Filter by membership status"
          >
            <option value="">All memberships</option>
            <option value="ACTIVE">Active Membership</option>
            <option value="EXPIRED">Expired</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="NONE">No Membership</option>
          </select>
          <Button type="submit" variant="primary">
            Apply
          </Button>
        </form>
      </SurfaceCard>

      {loading && !data ? (
        <LoadingState label="Loading customer directory..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          title="No matching customers"
          description="Try clearing your search or status filters."
        />
      ) : data ? (
        <SurfaceCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#ECE4D9] bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Contact</th>
                  <th className="px-5 py-3 font-semibold">Membership</th>
                  <th className="px-5 py-3 font-semibold">Bookings</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Joined</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE4D9]">
                {data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF6F0]/60">
                    <td className="px-5 py-3.5 font-semibold text-[#1F1A17]">
                      <Link href={`/customers/${c.id}`} className="hover:text-[#8C2D19]">
                        {c.fullName}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#6B6259]">
                      <div>{c.email || '—'}</div>
                      <div className="text-[#8D847A]">{c.phone || '—'}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      {c.latestMembership ? (
                        <div className="space-y-0.5">
                          <div className="text-xs font-medium text-[#1F1A17]">
                            {c.latestMembership.plan.name}
                          </div>
                          <StatusBadge tone={toneForStatus(c.latestMembership.status)}>
                            {humanizeEnum(c.latestMembership.status)}
                          </StatusBadge>
                        </div>
                      ) : (
                        <span className="text-xs text-[#8D847A]">None</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-[#1F1A17]">{c.activeBookingsCount}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={toneForStatus(c.status)}>
                        {c.status}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#8D847A]">
                      {formatDate(c.createdAtUtc)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-2">
                        <Link href={`/customers/${c.id}`}>
                          <Button variant="outline" size="sm">
                            View
                          </Button>
                        </Link>
                        {c.status !== 'DELETED' && (
                          <Button
                            variant={c.status === 'ACTIVE' ? 'secondary' : 'outline'}
                            size="sm"
                            onClick={() => toggleStatus(c)}
                          >
                            {c.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                          </Button>
                        )}
                      </div>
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
