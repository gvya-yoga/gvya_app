'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type { AnnouncementAudience, AnnouncementStatus, PaginatedResponse } from '@gvya/shared-types';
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
import { formatDateTime, fromLocalDateTimeInputToIso, humanizeEnum, toLocalDateTimeInput } from '@/lib/format';

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  status: AnnouncementStatus;
  scheduledForUtc: string | null;
  publishedAtUtc: string | null;
  queuedNotificationsCount: number;
  createdAtUtc: string;
  createdBy: { fullName: string };
}

export default function AnnouncementsPage() {
  const { status: authStatus, profile } = useAuth();
  const [data, setData] = useState<PaginatedResponse<AnnouncementRow> | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementRow | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<AnnouncementAudience>('ALL_CUSTOMERS');
  const [scheduledFor, setScheduledFor] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PaginatedResponse<AnnouncementRow>>('/admin/announcements', {
        query: { limit: 50, status: statusFilter || undefined },
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setBody('');
    setAudience('ALL_CUSTOMERS');
    setScheduledFor('');
    setModalOpen(true);
  };

  const openEdit = (a: AnnouncementRow) => {
    setEditing(a);
    setTitle(a.title);
    setBody(a.body);
    setAudience(a.audience);
    setScheduledFor(toLocalDateTimeInput(a.scheduledForUtc));
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiRequest(`/admin/announcements/${editing.id}`, {
          method: 'PATCH',
          body: {
            title: title.trim(),
            body: body.trim(),
            audience,
            scheduledForUtc: scheduledFor ? fromLocalDateTimeInputToIso(scheduledFor) : null,
          },
        });
        setNotice('Announcement updated.');
      } else {
        await apiRequest('/admin/announcements', {
          method: 'POST',
          body: {
            title: title.trim(),
            body: body.trim(),
            audience,
            ...(scheduledFor ? { scheduledForUtc: fromLocalDateTimeInputToIso(scheduledFor) } : {}),
          },
        });
        setNotice('Announcement saved.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save announcement.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async (a: AnnouncementRow) => {
    try {
      const res = await apiRequest<{ queuedNotifications: number; deliveryNote: string }>(
        `/admin/announcements/${a.id}/publish`,
        { method: 'POST' },
      );
      setNotice(
        `Published. ${res.queuedNotifications} notification_logs entry(ies) marked QUEUED (push delivery awaits FCM worker).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish announcement.');
    }
  };

  const handleUnpublish = async (a: AnnouncementRow) => {
    try {
      await apiRequest(`/admin/announcements/${a.id}/unpublish`, { method: 'POST' });
      setNotice('Announcement unpublished.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unpublish announcement.');
    }
  };

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Communications"
        title="Announcements"
        description="Draft, schedule, publish, and unpublish academy announcements. Published entries queue FCM notification logs — delivery is not claimed until confirmed by a worker."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            New Announcement
          </Button>
        }
      />

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      <div className="mb-5 flex justify-end">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${controlClassName} w-auto`}
        >
          <option value="">All statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="PUBLISHED">Published</option>
          <option value="UNPUBLISHED">Unpublished</option>
        </select>
      </div>

      {loading && !data ? (
        <LoadingState label="Loading announcements..." />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={load} />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          title="No announcements yet"
          description="Create an announcement draft to notify students or instructors."
        />
      ) : (
        <div className="space-y-3">
          {data?.items.map((a) => (
            <SurfaceCard key={a.id} className="p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">{a.title}</h2>
                    <StatusBadge tone={toneForStatus(a.status)}>{a.status}</StatusBadge>
                    <StatusBadge tone="default">{humanizeEnum(a.audience)}</StatusBadge>
                  </div>
                  <p className="text-sm text-[#6B6259]">{a.body}</p>
                  <p className="text-xs text-[#8D847A]">
                    Created {formatDateTime(a.createdAtUtc)} by {a.createdBy.fullName}
                    {a.scheduledForUtc ? ` • Scheduled for ${formatDateTime(a.scheduledForUtc)}` : ''}
                    {a.publishedAtUtc ? ` • Published ${formatDateTime(a.publishedAtUtc)}` : ''}
                    {a.queuedNotificationsCount > 0
                      ? ` • ${a.queuedNotificationsCount} notification(s) QUEUED`
                      : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button variant="outline" size="sm" onClick={() => openEdit(a)}>
                    Edit
                  </Button>
                  {a.status !== 'PUBLISHED' ? (
                    <Button variant="primary" size="sm" onClick={() => handlePublish(a)}>
                      Publish
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => handleUnpublish(a)}>
                      Unpublish
                    </Button>
                  )}
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Announcement' : 'New Announcement'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <InputField label="Title">
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className={controlClassName} />
          </InputField>
          <InputField label="Message">
            <textarea required rows={4} value={body} onChange={(e) => setBody(e.target.value)} className={controlClassName} />
          </InputField>
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField label="Audience">
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as AnnouncementAudience)}
                className={controlClassName}
              >
                <option value="ALL_CUSTOMERS">All Customers</option>
                <option value="ACTIVE_MEMBERS">Active Members</option>
                <option value="INSTRUCTORS">Instructors</option>
                <option value="ALL_USERS">All Users</option>
              </select>
            </InputField>
            <InputField label="Schedule For (optional)">
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className={controlClassName}
              />
            </InputField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editing ? 'Save Changes' : 'Create'}</Button>
          </div>
        </form>
      </Modal>
    </CrmShell>
  );
}
