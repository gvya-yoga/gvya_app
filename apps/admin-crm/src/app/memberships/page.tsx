'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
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
import { formatDate, formatDateTime, formatMoneyMinor, humanizeEnum } from '@/lib/format';

interface PlanRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  durationDays: number;
  totalCredits: number | null;
  priceMinor: number;
  currency: string;
  isActive: boolean;
  activeSubscribersCount: number;
}

interface MembershipRow {
  id: string;
  status: string;
  validFromUtc: string;
  validToUtc: string;
  creditBalance: number | null;
  user: { id: string; fullName: string; email: string | null };
  plan: { id: string; name: string; code: string; totalCredits: number | null };
}

interface LedgerEntry {
  id: string;
  delta: number;
  reason: string;
  note: string | null;
  createdAtUtc: string;
  createdBy: { fullName: string; role: string } | null;
}

interface CustomerOption {
  id: string;
  fullName: string;
  email: string | null;
}

export default function MembershipsPage() {
  const { status: authStatus, profile } = useAuth();
  const [tab, setTab] = useState<'memberships' | 'plans'>('memberships');
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [memberships, setMemberships] = useState<PaginatedResponse<MembershipRow> | null>(null);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Plan modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planCode, setPlanCode] = useState('');
  const [planName, setPlanName] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [planDuration, setPlanDuration] = useState(30);
  const [planCredits, setPlanCredits] = useState('');
  const [planPriceMajor, setPlanPriceMajor] = useState('');
  const [planCurrency, setPlanCurrency] = useState('INR');
  const [saving, setSaving] = useState(false);

  // Grant membership modal
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantUserId, setGrantUserId] = useState('');
  const [grantPlanId, setGrantPlanId] = useState('');
  const [grantNote, setGrantNote] = useState('');

  // Ledger & adjustment modal
  const [selectedMembership, setSelectedMembership] = useState<MembershipRow | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [adjDelta, setAdjDelta] = useState('1');
  const [adjNote, setAdjNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planRes, memRes, custRes] = await Promise.all([
        apiRequest<PlanRow[]>('/admin/membership-plans'),
        apiRequest<PaginatedResponse<MembershipRow>>('/admin/memberships', {
          query: { page, limit: 20, status: statusFilter || undefined },
        }),
        apiRequest<PaginatedResponse<CustomerOption>>('/admin/users', {
          query: { role: 'CUSTOMER', limit: 100 },
        }),
      ]);
      setPlans(planRes);
      setMemberships(memRes);
      setCustomers(custRes.items);
      if (!grantPlanId && planRes[0]) setGrantPlanId(planRes[0].id);
      if (!grantUserId && custRes.items[0]) setGrantUserId(custRes.items[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load memberships.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, grantPlanId, grantUserId]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    const priceMinor = Math.round(Number(planPriceMajor) * 100);
    if (!Number.isFinite(priceMinor) || priceMinor < 0) {
      setError('Enter a valid non-negative price.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/admin/membership-plans', {
        method: 'POST',
        body: {
          code: planCode.trim().toUpperCase(),
          name: planName.trim(),
          description: planDesc.trim() || undefined,
          durationDays: Number(planDuration),
          totalCredits: planCredits.trim() ? Number(planCredits) : null,
          priceMinor,
          currency: planCurrency.trim().toUpperCase() || 'INR',
        },
      });
      setPlanModalOpen(false);
      setPlanCode('');
      setPlanName('');
      setPlanDesc('');
      setPlanCredits('');
      setPlanPriceMajor('');
      setNotice('Membership plan created and audited.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create plan.');
    } finally {
      setSaving(false);
    }
  };

  const togglePlanActive = async (plan: PlanRow) => {
    try {
      await apiRequest(`/admin/membership-plans/${plan.id}`, {
        method: 'PATCH',
        body: { isActive: !plan.isActive },
      });
      setNotice(`Plan "${plan.name}" is now ${!plan.isActive ? 'active' : 'inactive'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update plan.');
    }
  };

  const handleGrantMembership = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/admin/memberships/grant', {
        method: 'POST',
        body: {
          userId: grantUserId,
          planId: grantPlanId,
          note: grantNote.trim(),
        },
      });
      setGrantOpen(false);
      setGrantNote('');
      setNotice('Membership granted and recorded in audit log.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to grant membership.');
    } finally {
      setSaving(false);
    }
  };

  const openLedger = async (m: MembershipRow) => {
    setSelectedMembership(m);
    setLedger([]);
    setAdjNote('');
    try {
      const detail = await apiRequest<{ creditLedger: LedgerEntry[]; creditBalance: number | null }>(
        `/admin/memberships/${m.id}`,
      );
      setLedger(detail.creditLedger);
      setSelectedMembership({ ...m, creditBalance: detail.creditBalance });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load credit ledger.');
    }
  };

  const handleAdjustCredits = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMembership) return;
    const delta = Number(adjDelta);
    if (!Number.isInteger(delta) || delta === 0) {
      setError('Adjustment delta must be a non-zero integer.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/admin/memberships/${selectedMembership.id}/adjust-credits`, {
        method: 'POST',
        body: { delta, note: adjNote.trim() },
      });
      setNotice('Immutable credit ledger adjustment recorded.');
      await openLedger(selectedMembership);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to adjust credits.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (m: MembershipRow, status: 'ACTIVE' | 'SUSPENDED' | 'CANCELLED') => {
    try {
      await apiRequest(`/admin/memberships/${m.id}/status`, {
        method: 'PATCH',
        body: { status, reason: `Status updated to ${status} via Admin CRM` },
      });
      setNotice(`Membership status updated to ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update membership status.');
    }
  };

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Memberships"
        title="Plans & Subscriptions"
        description="Credit balances are strictly derived from the append-only membership credit ledger."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setPlanModalOpen(true)}>
              <Plus className="h-4 w-4" />
              New Plan
            </Button>
            <Button
              size="sm"
              onClick={() => setGrantOpen(true)}
              disabled={plans.length === 0 || customers.length === 0}
            >
              Grant Membership
            </Button>
          </>
        }
      />

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={tab === 'memberships' ? 'primary' : 'secondary'}
            onClick={() => setTab('memberships')}
          >
            Customer Memberships
          </Button>
          <Button
            size="sm"
            variant={tab === 'plans' ? 'primary' : 'secondary'}
            onClick={() => setTab('plans')}
          >
            Membership Plans ({plans.length})
          </Button>
        </div>
        {tab === 'memberships' && (
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className={`${controlClassName} w-auto`}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="EXPIRED">Expired</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        )}
      </div>

      {loading ? (
        <LoadingState label="Loading membership data..." />
      ) : error && !memberships ? (
        <ErrorState message={error} onRetry={load} />
      ) : tab === 'plans' ? (
        plans.length === 0 ? (
          <EmptyState
            title="No membership plans configured"
            description="Create a membership plan using academy-approved pricing and duration."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((p) => (
              <SurfaceCard key={p.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8D847A]">
                      {p.code}
                    </p>
                    <h2 className="font-editorial mt-0.5 text-xl font-bold text-[#1F1A17]">
                      {p.name}
                    </h2>
                  </div>
                  <StatusBadge tone={p.isActive ? 'success' : 'danger'}>
                    {p.isActive ? 'Active' : 'Inactive'}
                  </StatusBadge>
                </div>
                <p className="font-editorial mt-3 text-2xl font-bold text-[#8C2D19]">
                  {formatMoneyMinor(p.priceMinor, p.currency)}
                </p>
                <p className="mt-1 text-xs text-[#6B6259]">
                  {p.durationDays} days •{' '}
                  {p.totalCredits === null ? 'Unlimited (weekly cap)' : `${p.totalCredits} credits`}
                </p>
                {p.description && (
                  <p className="mt-2 text-xs text-[#6B6259]">{p.description}</p>
                )}
                <div className="mt-auto flex items-center justify-between border-t border-[#ECE4D9] pt-4 text-xs text-[#6B6259]">
                  <span>{p.activeSubscribersCount} active</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => togglePlanActive(p)}
                  >
                    {p.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </SurfaceCard>
            ))}
          </div>
        )
      ) : memberships && memberships.items.length === 0 ? (
        <EmptyState
          title="No customer memberships found"
          description="Grant a membership to a customer or adjust your filter."
        />
      ) : memberships ? (
        <SurfaceCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#ECE4D9] bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Member</th>
                  <th className="px-5 py-3 font-semibold">Plan</th>
                  <th className="px-5 py-3 font-semibold">Validity</th>
                  <th className="px-5 py-3 font-semibold">Credits</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE4D9]">
                {memberships.items.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#1F1A17]">{m.user.fullName}</div>
                      <div className="text-xs text-[#8D847A]">{m.user.email || '—'}</div>
                    </td>
                    <td className="px-5 py-3.5 text-[#1F1A17]">{m.plan.name}</td>
                    <td className="px-5 py-3.5 text-xs text-[#6B6259]">
                      {formatDate(m.validFromUtc)} – {formatDate(m.validToUtc)}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-[#1F1A17]">
                      {m.creditBalance === null ? 'Unlimited' : m.creditBalance}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={toneForStatus(m.status)}>{m.status}</StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => openLedger(m)}>
                          Ledger
                        </Button>
                        {m.status === 'ACTIVE' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleStatusChange(m, 'SUSPENDED')}
                          >
                            Suspend
                          </Button>
                        )}
                        {m.status === 'SUSPENDED' && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleStatusChange(m, 'ACTIVE')}
                          >
                            Reactivate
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
            page={memberships.pagination.page}
            limit={memberships.pagination.limit}
            total={memberships.pagination.total}
            onPageChange={setPage}
          />
        </SurfaceCard>
      ) : null}

      {/* Create Plan Modal */}
      <Modal
        open={planModalOpen}
        title="Create Membership Plan"
        description="Enter academy-approved pricing and validity. Monetary values are stored in integer minor units."
        onClose={() => setPlanModalOpen(false)}
      >
        <form onSubmit={handleCreatePlan} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField label="Plan Code">
              <input required value={planCode} onChange={(e) => setPlanCode(e.target.value)} placeholder="MONTHLY_SADHANA" className={controlClassName} />
            </InputField>
            <InputField label="Display Name">
              <input required value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="Monthly Sadhana" className={controlClassName} />
            </InputField>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <InputField label="Price (major units)">
              <input type="number" step="0.01" min="0" required value={planPriceMajor} onChange={(e) => setPlanPriceMajor(e.target.value)} className={controlClassName} />
            </InputField>
            <InputField label="Currency">
              <input maxLength={3} required value={planCurrency} onChange={(e) => setPlanCurrency(e.target.value)} className={controlClassName} />
            </InputField>
            <InputField label="Duration (days)">
              <input type="number" min="1" required value={planDuration} onChange={(e) => setPlanDuration(Number(e.target.value))} className={controlClassName} />
            </InputField>
          </div>
          <InputField label="Total Credits (optional)" hint="Leave blank for unlimited within 3/week cap (TBD-02)">
            <input type="number" min="1" value={planCredits} onChange={(e) => setPlanCredits(e.target.value)} className={controlClassName} />
          </InputField>
          <InputField label="Description">
            <textarea rows={2} value={planDesc} onChange={(e) => setPlanDesc(e.target.value)} className={controlClassName} />
          </InputField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPlanModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Create Plan</Button>
          </div>
        </form>
      </Modal>

      {/* Grant Membership Modal */}
      <Modal
        open={grantOpen}
        title="Grant Membership"
        description="Manually grants an active membership with full audit logging. Does not create fake payment records."
        onClose={() => setGrantOpen(false)}
      >
        <form onSubmit={handleGrantMembership} className="space-y-4">
          <InputField label="Customer">
            <select required value={grantUserId} onChange={(e) => setGrantUserId(e.target.value)} className={controlClassName}>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.fullName} ({c.email || c.id.slice(0, 8)})</option>
              ))}
            </select>
          </InputField>
          <InputField label="Plan">
            <select required value={grantPlanId} onChange={(e) => setGrantPlanId(e.target.value)} className={controlClassName}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.durationDays}d)</option>
              ))}
            </select>
          </InputField>
          <InputField label="Reason / Audit Note">
            <input required value={grantNote} onChange={(e) => setGrantNote(e.target.value)} placeholder="Scholarship / offline receipt reference" className={controlClassName} />
          </InputField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setGrantOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Grant Membership</Button>
          </div>
        </form>
      </Modal>

      {/* Credit Ledger Modal */}
      <Modal
        open={selectedMembership !== null}
        title="Membership Credit Ledger"
        description="Append-only ledger entries. Balances are never silently overwritten."
        onClose={() => setSelectedMembership(null)}
        maxWidth="max-w-2xl"
      >
        {selectedMembership && (
          <div className="space-y-5">
            <div className="rounded-md border border-[#ECE4D9] bg-[#FAF6F0] p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#1F1A17]">{selectedMembership.user.fullName}</span>
                <StatusBadge tone={toneForStatus(selectedMembership.status)}>{selectedMembership.status}</StatusBadge>
              </div>
              <p className="mt-1 text-xs text-[#6B6259]">
                {selectedMembership.plan.name} • Balance:{' '}
                <strong>{selectedMembership.creditBalance === null ? 'Unlimited' : selectedMembership.creditBalance}</strong>
              </p>
            </div>

            <form onSubmit={handleAdjustCredits} className="grid gap-3 rounded-md border border-[#E8DFD3] p-4 sm:grid-cols-[110px_1fr_auto] sm:items-end">
              <InputField label="Delta">
                <input type="number" required value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} className={controlClassName} />
              </InputField>
              <InputField label="Audit Reason">
                <input required value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="Reason for adjustment" className={controlClassName} />
              </InputField>
              <Button type="submit" loading={saving}>Append</Button>
            </form>

            {ledger.length === 0 ? (
              <p className="text-center text-xs text-[#8D847A]">No credit ledger entries yet.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-md border border-[#ECE4D9]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6F0] uppercase tracking-[0.05em] text-[#6B6259]">
                    <tr>
                      <th className="px-4 py-2.5">Delta</th>
                      <th className="px-4 py-2.5">Reason</th>
                      <th className="px-4 py-2.5">Note</th>
                      <th className="px-4 py-2.5">When</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE4D9]">
                    {ledger.map((e) => (
                      <tr key={e.id}>
                        <td className={`px-4 py-2 font-bold ${e.delta >= 0 ? 'text-[#496342]' : 'text-[#9B2222]'}`}>
                          {e.delta > 0 ? `+${e.delta}` : e.delta}
                        </td>
                        <td className="px-4 py-2 text-[#1F1A17]">{humanizeEnum(e.reason)}</td>
                        <td className="px-4 py-2 text-[#6B6259]">{e.note || '—'}</td>
                        <td className="px-4 py-2 text-[#8D847A]">{formatDateTime(e.createdAtUtc)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}
