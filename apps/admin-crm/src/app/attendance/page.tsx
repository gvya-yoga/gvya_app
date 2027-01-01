'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { AttendanceStatus, PaginatedResponse } from '@gvya/shared-types';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  Banner,
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  controlClassName,
  toneForStatus,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime, humanizeEnum } from '@/lib/format';

interface SessionOption {
  id: string;
  title: string;
  startsAtUtc: string;
  mode: string;
}

interface AttendeeRow {
  id: string; // bookingId
  status: string;
  bookedAtUtc: string;
  user: { id: string; fullName: string };
  attendance: { status: AttendanceStatus; markedAtUtc: string } | null;
}

interface AttendanceHistoryRow {
  id: string;
  status: AttendanceStatus;
  source: string;
  notes: string | null;
  markedAtUtc: string;
  markedBy: { fullName: string; role: string } | null;
  booking: {
    user: { fullName: string; email: string | null };
    session: { title?: string | null; startsAtUtc: string; template: { title: string } | null };
  };
}

function AttendanceContent() {
  const { status: authStatus, profile } = useAuth();
  const isAdmin = profile?.role === 'ADMIN';
  const params = useSearchParams();
  const initialSessionId = params.get('sessionId') || '';

  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState(initialSessionId);
  const [roster, setRoster] = useState<AttendeeRow[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [history, setHistory] = useState<AttendanceHistoryRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      if (isAdmin) {
        const res = await apiRequest<PaginatedResponse<SessionOption>>('/admin/classes/sessions', {
          query: { limit: 100 },
        });
        setSessions(res.items);
        if (!selectedSessionId && res.items[0]) {
          setSelectedSessionId(res.items[0].id);
        }
        const hist = await apiRequest<PaginatedResponse<AttendanceHistoryRow>>(
          '/admin/attendance',
          { query: { limit: 30 } },
        );
        setHistory(hist.items);
      } else {
        const res = await apiRequest<
          Array<{
            id: string;
            title?: string | null;
            startsAtUtc: string;
            mode: string;
            template: { title: string } | null;
          }>
        >('/instructor/sessions');
        const mapped = res.map((s) => ({
          id: s.id,
          title: s.title ?? s.template?.title ?? 'Yoga Class',
          startsAtUtc: s.startsAtUtc,
          mode: s.mode,
        }));
        setSessions(mapped);
        if (!selectedSessionId && mapped[0]) {
          setSelectedSessionId(mapped[0].id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sessions.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, selectedSessionId]);

  const loadRoster = useCallback(async (sessionId: string) => {
    if (!sessionId) {
      setRoster([]);
      return;
    }
    setError(null);
    try {
      const res = await apiRequest<{ attendees: AttendeeRow[] }>(
        `/instructor/sessions/${sessionId}/attendees`,
      );
      setRoster(res.attendees);
      const initial: Record<string, AttendanceStatus> = {};
      for (const a of res.attendees) {
        if (a.attendance?.status) initial[a.id] = a.attendance.status;
      }
      setDraftStatuses(initial);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load session roster.');
    }
  }, []);

  useEffect(() => {
    if (authStatus === 'authenticated' && profile) void loadSessions();
  }, [authStatus, profile, loadSessions]);

  useEffect(() => {
    if (selectedSessionId) void loadRoster(selectedSessionId);
  }, [selectedSessionId, loadRoster]);

  const handleSave = async () => {
    if (!selectedSessionId) return;
    const records = Object.entries(draftStatuses).map(([bookingId, status]) => ({
      bookingId,
      status,
    }));
    if (records.length === 0) {
      setError('Select an attendance status for at least one participant.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/instructor/sessions/${selectedSessionId}/attendance`, {
        method: 'POST',
        body: { records },
      });
      setNotice(
        `Saved ${records.length} attendance record(s) with source ${
          isAdmin ? 'ADMIN_OVERRIDE' : 'INSTRUCTOR_MANUAL'
        }.`,
      );
      await loadRoster(selectedSessionId);
      if (isAdmin) {
        const hist = await apiRequest<PaginatedResponse<AttendanceHistoryRow>>(
          '/admin/attendance',
          { query: { limit: 30 } },
        );
        setHistory(hist.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record attendance.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <CrmShell>
      <PageHeader
        eyebrow="Attendance"
        title="Session Attendance"
        description="Mark PRESENT, LATE, EXCUSED, or ABSENT. Customer-reported meeting joins never establish attendance; manual overrides take precedence."
        actions={
          roster.length > 0 ? (
            <Button onClick={handleSave} loading={saving}>
              Save Attendance
            </Button>
          ) : undefined
        }
      />

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      <SurfaceCard className="mb-5 p-4">
        <label className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#6B6259]">
            Select Session
          </span>
          <select
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className={`${controlClassName} max-w-xl`}
          >
            <option value="">Choose a session...</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} — {formatDateTime(s.startsAtUtc)} ({s.mode})
              </option>
            ))}
          </select>
        </label>
      </SurfaceCard>

      {loading ? (
        <LoadingState label="Loading sessions..." />
      ) : !selectedSessionId ? (
        <EmptyState
          title="Select a session"
          description="Pick a class session above to view confirmed participants and record attendance."
        />
      ) : roster.length === 0 ? (
        <EmptyState
          title="No confirmed participants"
          description="Participants appear here once they have a confirmed booking for this session."
        />
      ) : (
        <SurfaceCard className="mb-7 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#ECE4D9] bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Participant</th>
                  <th className="px-5 py-3 font-semibold">Booking Status</th>
                  <th className="px-5 py-3 font-semibold">Current Attendance</th>
                  <th className="px-5 py-3 font-semibold">Set Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE4D9]">
                {roster.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3.5 font-medium text-[#1F1A17]">{r.user.fullName}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={toneForStatus(r.status)}>
                        {humanizeEnum(r.status)}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5">
                      {r.attendance ? (
                        <StatusBadge tone={toneForStatus(r.attendance.status)}>
                          {r.attendance.status}
                        </StatusBadge>
                      ) : (
                        <span className="text-xs text-[#8D847A]">Unmarked</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as AttendanceStatus[]).map(
                          (st) => {
                            const active = draftStatuses[r.id] === st;
                            return (
                              <Button
                                key={st}
                                size="sm"
                                variant={active ? 'primary' : 'outline'}
                                onClick={() =>
                                  setDraftStatuses((prev) => ({ ...prev, [r.id]: st }))
                                }
                              >
                                {st}
                              </Button>
                            );
                          },
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}

      {isAdmin && (
        <SurfaceCard className="overflow-hidden">
          <div className="border-b border-[#ECE4D9] px-6 py-4">
            <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">
              Recent Attendance History
            </h2>
            <p className="text-xs text-[#6B6259]">
              Shows authoritative source (`INSTRUCTOR_MANUAL`, `ADMIN_OVERRIDE`, or verified `LIVE_JOIN_EVENT`).
            </p>
          </div>
          {history.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No attendance history yet"
                description="Recorded attendance entries will appear here once marked."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Participant</th>
                    <th className="px-5 py-3 font-semibold">Session</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Source</th>
                    <th className="px-5 py-3 font-semibold">Recorded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE4D9]">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-5 py-3 font-medium text-[#1F1A17]">
                        {h.booking.user.fullName}
                      </td>
                      <td className="px-5 py-3 text-xs text-[#6B6259]">
                        {h.booking.session.title ?? h.booking.session.template?.title ?? 'Yoga Class'}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge tone={toneForStatus(h.status)}>{h.status}</StatusBadge>
                      </td>
                      <td className="px-5 py-3 text-xs text-[#6B6259]">
                        {humanizeEnum(h.source)}
                      </td>
                      <td className="px-5 py-3 text-xs text-[#8D847A]">
                        {formatDateTime(h.markedAtUtc)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SurfaceCard>
      )}
    </CrmShell>
  );
}

export default function AttendancePage() {
  return (
    <Suspense
      fallback={
        <CrmShell>
          <LoadingState label="Loading attendance..." />
        </CrmShell>
      }
    >
      <AttendanceContent />
    </Suspense>
  );
}
