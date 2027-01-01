'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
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
  StatusBadge,
  SurfaceCard,
  controlClassName,
  toneForStatus,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

interface InstructorRow {
  id: string;
  userId: string;
  bio: string | null;
  specialties: string[];
  isActive: boolean;
  totalSessionsCount: number;
  upcomingSessions: Array<{ id: string; startsAtUtc: string; status: string }>;
  user: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    role: string;
    status: string;
  };
}

interface EligibleUser {
  id: string;
  fullName: string;
  email: string | null;
  role: string;
}

export default function InstructorsPage() {
  const { status: authStatus, profile } = useAuth();
  const [items, setItems] = useState<InstructorRow[]>([]);
  const [eligible, setEligible] = useState<EligibleUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InstructorRow | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [specialtiesText, setSpecialtiesText] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: InstructorRow[]; eligibleUsers: EligibleUser[] }>(
        '/admin/instructors',
      );
      setItems(res.items);
      setEligible(res.eligibleUsers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load instructors.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const openCreate = () => {
    setEditing(null);
    setSelectedUserId(eligible[0]?.id || '');
    setFullName('');
    setPhone('');
    setBio('');
    setSpecialtiesText('');
    setModalOpen(true);
  };

  const openEdit = (inst: InstructorRow) => {
    setEditing(inst);
    setSelectedUserId(inst.userId);
    setFullName(inst.user.fullName);
    setPhone(inst.user.phone || '');
    setBio(inst.bio || '');
    setSpecialtiesText(inst.specialties.join(', '));
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const specialties = specialtiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editing) {
        await apiRequest(`/admin/instructors/${editing.userId}`, {
          method: 'PATCH',
          body: { fullName: fullName.trim(), phone: phone.trim(), bio: bio.trim(), specialties },
        });
        setNotice(`Updated instructor profile for ${fullName.trim()}.`);
      } else {
        await apiRequest('/admin/instructors', {
          method: 'POST',
          body: { userId: selectedUserId, bio: bio.trim(), specialties, isActive: true },
        });
        setNotice('Instructor profile created and audited.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save instructor.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (inst: InstructorRow) => {
    try {
      await apiRequest(`/admin/instructors/${inst.userId}`, {
        method: 'PATCH',
        body: { isActive: !inst.isActive },
      });
      setNotice(
        `${inst.user.fullName} marked ${!inst.isActive ? 'active' : 'inactive'}.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update instructor status.');
    }
  };

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Faculty"
        title="Instructors"
        description="Manage academy instructors, specialties, assigned sessions, and active availability."
        actions={
          <Button onClick={openCreate} disabled={eligible.length === 0}>
            <Plus className="h-4 w-4" />
            Add Instructor Profile
          </Button>
        }
      />

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {eligible.length === 0 && !loading && (
        <Banner
          tone="info"
          message="To add a new instructor, first grant an existing user the INSTRUCTOR role via the API/database. Users never self-promote."
        />
      )}

      {loading && items.length === 0 ? (
        <LoadingState label="Loading instructors..." />
      ) : error && items.length === 0 ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No instructor profiles yet"
          description="Create instructor profiles for accounts holding INSTRUCTOR or ADMIN role."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((inst) => (
            <SurfaceCard key={inst.id} className="flex flex-col p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">
                    {inst.user.fullName}
                  </h2>
                  <p className="text-xs text-[#6B6259]">
                    {inst.user.email || '—'} {inst.user.phone ? `• ${inst.user.phone}` : ''}
                  </p>
                </div>
                <StatusBadge tone={inst.isActive ? 'success' : 'danger'}>
                  {inst.isActive ? 'Active' : 'Inactive'}
                </StatusBadge>
              </div>

              {inst.bio && (
                <p className="mt-3 text-sm text-[#6B6259] line-clamp-2">{inst.bio}</p>
              )}

              {inst.specialties.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {inst.specialties.map((sp) => (
                    <StatusBadge key={sp} tone="terracotta">
                      {sp}
                    </StatusBadge>
                  ))}
                </div>
              )}

              <div className="mt-4 rounded-md border border-[#ECE4D9] bg-[#FAF6F0] p-3 text-xs text-[#6B6259]">
                <div className="flex items-center justify-between font-medium text-[#1F1A17]">
                  <span>Total Assigned Sessions</span>
                  <span>{inst.totalSessionsCount}</span>
                </div>
                {inst.upcomingSessions.length > 0 ? (
                  <p className="mt-1 text-[#6B6259]">
                    Next: {formatDateTime(inst.upcomingSessions[0].startsAtUtc)}{' '}
                    <StatusBadge tone={toneForStatus(inst.upcomingSessions[0].status)}>
                      {inst.upcomingSessions[0].status}
                    </StatusBadge>
                  </p>
                ) : (
                  <p className="mt-1 text-[#8D847A]">No upcoming sessions scheduled.</p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#ECE4D9] pt-4">
                <Link href={`/sessions?instructorId=${inst.userId}`}>
                  <Button variant="ghost" size="sm">
                    View Schedule
                  </Button>
                </Link>
                <Button variant="outline" size="sm" onClick={() => openEdit(inst)}>
                  Edit
                </Button>
                <Button
                  variant={inst.isActive ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={() => toggleActive(inst)}
                >
                  {inst.isActive ? 'Deactivate' : 'Activate'}
                </Button>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Instructor Profile' : 'Add Instructor Profile'}
        description="Instructor ownership and session assignments are strictly enforced by the backend."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {!editing ? (
            <InputField label="Select Eligible User">
              <select
                required
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className={controlClassName}
              >
                {eligible.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.email || u.role})
                  </option>
                ))}
              </select>
            </InputField>
          ) : (
            <>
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
            </>
          )}
          <InputField label="Bio">
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className={controlClassName}
            />
          </InputField>
          <InputField label="Specialties" hint="Comma-separated (e.g. Hatha, Pranayama, Alignment)">
            <input
              value={specialtiesText}
              onChange={(e) => setSpecialtiesText(e.target.value)}
              className={controlClassName}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Save Changes' : 'Create Profile'}
            </Button>
          </div>
        </form>
      </Modal>
    </CrmShell>
  );
}
