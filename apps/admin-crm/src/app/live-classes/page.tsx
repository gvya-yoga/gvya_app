'use client';

import { useCallback, useEffect, useState } from 'react';
import { Video, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  Banner,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  toneForStatus,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';
import { formatDateTime, formatDurationSeconds } from '@/lib/format';

interface ProviderStatus {
  provider: string;
  jitsiConfigured: boolean;
  algorithm: string;
  serverUrl: string | null;
  appIdConfigured: boolean;
  kidConfigured: boolean;
  privateKeyConfigured: boolean;
  webhookConfigured: boolean;
  webhookAuthMode: string;
}

interface OnlineSessionRow {
  sessionId: string;
  title: string;
  instructor: { id: string; fullName: string };
  startsAtUtc: string;
  endsAtUtc: string;
  sessionStatus: string;
  bookedCount: number;
  capacity: number;
  liveRoomStatus: string;
  recordingEnabled: boolean;
  uniqueJoinedCount: number;
  recordingsCount: number;
}

interface ParticipantSummary {
  uniqueParticipantCount: number;
  bookedCount: number;
  presentCount: number;
  attendanceVerificationNote: string;
  participants: Array<{
    userId: string;
    fullName: string;
    role: string;
    joinCount: number;
    totalDurationSeconds: number;
    attendanceStatus: string | null;
    eventSources: string[];
  }>;
}

interface RecordingMeta {
  id: string;
  title: string;
  status: string;
  durationSeconds: number | null;
  failureReason: string | null;
  recordedAtUtc: string | null;
  expiresAtUtc: string | null;
  storageObject: { contentType: string; sizeBytes: string; visibility: string } | null;
}

export default function LiveClassesPage() {
  const { status: authStatus, profile } = useAuth();
  const isAdmin = profile?.role === 'ADMIN';

  const [provider, setProvider] = useState<ProviderStatus | null>(null);
  const [sessions, setSessions] = useState<OnlineSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [participantsModal, setParticipantsModal] = useState<{
    title: string;
    summary: ParticipantSummary;
  } | null>(null);

  const [recordingsModal, setRecordingsModal] = useState<{
    title: string;
    items: RecordingMeta[];
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prov, list] = await Promise.all([
        apiRequest<ProviderStatus>('/live-classes/provider-status'),
        apiRequest<{ items: OnlineSessionRow[] }>('/instructor/live-classes/sessions'),
      ]);
      setProvider(prov);
      setSessions(list.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load live class status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    void load();
  }, [authStatus, load]);

  const openParticipants = async (s: OnlineSessionRow) => {
    try {
      const summary = await apiRequest<ParticipantSummary>(
        `/instructor/live-classes/sessions/${s.sessionId}/participants`,
      );
      setParticipantsModal({ title: s.title, summary });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load participants.');
    }
  };

  const openRecordings = async (s: OnlineSessionRow) => {
    try {
      const items = await apiRequest<RecordingMeta[]>(
        `/admin/live-classes/sessions/${s.sessionId}/recordings`,
      );
      setRecordingsModal({ title: s.title, items });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recording metadata.');
    }
  };

  return (
    <CrmShell>
      <PageHeader
        eyebrow="Live Video"
        title="Live Classes & Recordings"
        description="Monitor 8x8 JaaS provider readiness, online rooms, participant logs, and private recording metadata."
      />

      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {/* Provider Status */}
      {provider && (
        <SurfaceCard className="mb-6 p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              {provider.jitsiConfigured ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#496342]" />
              ) : (
                <ShieldAlert className="mt-0.5 h-5 w-5 text-[#8A5A12]" />
              )}
              <div>
                <h2 className="font-editorial text-lg font-bold text-[#1F1A17]">
                  Provider: 8x8 JaaS ({provider.algorithm})
                </h2>
                <p className="text-xs text-[#6B6259]">
                  {provider.jitsiConfigured
                    ? `Configured for ${provider.serverUrl}. Live room token issuance active.`
                    : 'Not configured yet. Supply App ID, kid, and RS256 private key in backend env to enable real meetings.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone={provider.appIdConfigured ? 'success' : 'warning'}>
                App ID: {provider.appIdConfigured ? 'Set' : 'Missing'}
              </StatusBadge>
              <StatusBadge tone={provider.kidConfigured ? 'success' : 'warning'}>
                Key ID: {provider.kidConfigured ? 'Set' : 'Missing'}
              </StatusBadge>
              <StatusBadge tone={provider.privateKeyConfigured ? 'success' : 'warning'}>
                RS256 Key: {provider.privateKeyConfigured ? 'Set' : 'Missing'}
              </StatusBadge>
              <StatusBadge tone={provider.webhookConfigured ? 'success' : 'warning'}>
                Webhook Auth: {provider.webhookAuthMode}
              </StatusBadge>
            </div>
          </div>
        </SurfaceCard>
      )}

      {loading && sessions.length === 0 ? (
        <LoadingState label="Loading online sessions..." />
      ) : error && sessions.length === 0 ? (
        <ErrorState message={error} onRetry={load} />
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No online sessions found"
          description="Schedule an ONLINE session in Sessions to manage its live room and recordings."
        />
      ) : (
        <SurfaceCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#ECE4D9] bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Session</th>
                  <th className="px-5 py-3 font-semibold">Instructor</th>
                  <th className="px-5 py-3 font-semibold">Schedule</th>
                  <th className="px-5 py-3 font-semibold">Room Status</th>
                  <th className="px-5 py-3 font-semibold">Joined</th>
                  <th className="px-5 py-3 font-semibold">Recordings</th>
                  <th className="px-5 py-3 text-right font-semibold">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE4D9]">
                {sessions.map((s) => (
                  <tr key={s.sessionId}>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2 font-semibold text-[#1F1A17]">
                        <Video className="h-4 w-4 text-[#8C2D19]" />
                        {s.title}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-[#6B6259]">{s.instructor.fullName}</td>
                    <td className="px-5 py-3.5 text-xs text-[#6B6259]">
                      {formatDateTime(s.startsAtUtc)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={toneForStatus(s.liveRoomStatus)}>
                        {s.liveRoomStatus}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#1F1A17]">
                      {s.uniqueJoinedCount} / {s.bookedCount} booked
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#1F1A17]">
                      {s.recordingsCount}{' '}
                      <span className="text-[#8D847A]">
                        ({s.recordingEnabled ? 'Rec ON' : 'Rec OFF'})
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => openParticipants(s)}>
                          Participants
                        </Button>
                        {isAdmin && (
                          <Button variant="secondary" size="sm" onClick={() => openRecordings(s)}>
                            Recordings
                          </Button>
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

      {/* Participants Modal */}
      <Modal
        open={participantsModal !== null}
        title={participantsModal ? `Participants — ${participantsModal.title}` : 'Participants'}
        onClose={() => setParticipantsModal(null)}
        maxWidth="max-w-2xl"
      >
        {participantsModal && (
          <div className="space-y-4">
            <p className="rounded-md border border-[#E8DFD3] bg-[#FAF6F0] p-3 text-xs text-[#6B6259]">
              {participantsModal.summary.attendanceVerificationNote}
            </p>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded border border-[#ECE4D9] p-3">
                <p className="font-editorial text-2xl font-bold">{participantsModal.summary.bookedCount}</p>
                <p className="text-[11px] uppercase text-[#6B6259]">Booked</p>
              </div>
              <div className="rounded border border-[#ECE4D9] p-3">
                <p className="font-editorial text-2xl font-bold">{participantsModal.summary.uniqueParticipantCount}</p>
                <p className="text-[11px] uppercase text-[#6B6259]">Unique Joined</p>
              </div>
              <div className="rounded border border-[#ECE4D9] p-3">
                <p className="font-editorial text-2xl font-bold">{participantsModal.summary.presentCount}</p>
                <p className="text-[11px] uppercase text-[#6B6259]">Present</p>
              </div>
            </div>
            {participantsModal.summary.participants.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#8D847A]">No join events recorded yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF6F0] uppercase text-[#6B6259]">
                  <tr>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Role</th>
                    <th className="px-3 py-2">Duration</th>
                    <th className="px-3 py-2">Sources</th>
                    <th className="px-3 py-2">Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE4D9]">
                  {participantsModal.summary.participants.map((p) => (
                    <tr key={p.userId}>
                      <td className="px-3 py-2 font-medium text-[#1F1A17]">{p.fullName}</td>
                      <td className="px-3 py-2 text-[#6B6259]">{p.role}</td>
                      <td className="px-3 py-2 text-[#6B6259]">{formatDurationSeconds(p.totalDurationSeconds)}</td>
                      <td className="px-3 py-2 text-[#6B6259]">{p.eventSources.join(', ')}</td>
                      <td className="px-3 py-2">
                        {p.attendanceStatus ? (
                          <StatusBadge tone={toneForStatus(p.attendanceStatus)}>{p.attendanceStatus}</StatusBadge>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Modal>

      {/* Recordings Metadata Modal */}
      <Modal
        open={recordingsModal !== null}
        title={recordingsModal ? `Recordings — ${recordingsModal.title}` : 'Recordings'}
        description="Metadata only. Private storage objects are never exposed with permanent public URLs."
        onClose={() => setRecordingsModal(null)}
        maxWidth="max-w-2xl"
      >
        {recordingsModal && recordingsModal.items.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#8D847A]">No recording metadata exists for this session.</p>
        ) : (
          <div className="space-y-3">
            {recordingsModal?.items.map((r) => (
              <div key={r.id} className="rounded-md border border-[#E8DFD3] bg-[#FAF6F0] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#1F1A17]">{r.title}</span>
                  <StatusBadge tone={toneForStatus(r.status)}>{r.status}</StatusBadge>
                </div>
                <p className="mt-1 text-[#6B6259]">
                  Duration: {formatDurationSeconds(r.durationSeconds)} • Visibility:{' '}
                  {r.storageObject?.visibility || 'Not uploaded'} • Expires: {formatDateTime(r.expiresAtUtc)}
                </p>
                {r.failureReason && (
                  <p className="mt-1.5 text-[#9B2222]">Failure: {r.failureReason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}
