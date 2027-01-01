'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AcademyConfigDto, WeekStartDay } from '@gvya/shared-types';
import { useAuth } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import {
  Banner,
  Button,
  ErrorState,
  InputField,
  LoadingState,
  PageHeader,
  SurfaceCard,
  controlClassName,
} from '@/components/ui/primitives';
import { apiRequest } from '@/lib/api-client';

export default function SettingsPage() {
  const { status: authStatus, profile } = useAuth();
  const [config, setConfig] = useState<AcademyConfigDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [academyName, setAcademyName] = useState('');
  const [timezone, setTimezone] = useState('');
  const [weekStartDay, setWeekStartDay] = useState<WeekStartDay>('MONDAY');
  const [maxBookingsPerWeek, setMaxBookingsPerWeek] = useState(3);
  const [bookingOpenDaysAhead, setBookingOpenDaysAhead] = useState('');
  const [bookingCloseMinutesBefore, setBookingCloseMinutesBefore] = useState('');
  const [cancelFreeCutoffMinutes, setCancelFreeCutoffMinutes] = useState('');
  const [jitsiOpenMin, setJitsiOpenMin] = useState('');
  const [jitsiCloseMin, setJitsiCloseMin] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const cfg = await apiRequest<AcademyConfigDto>('/academy/config');
      setConfig(cfg);
      setAcademyName(cfg.academyName);
      setTimezone(cfg.timezone);
      setWeekStartDay(cfg.weekStartDay);
      setMaxBookingsPerWeek(cfg.maxBookingsPerWeek);
      setBookingOpenDaysAhead(cfg.bookingOpenDaysAhead?.toString() ?? '');
      setBookingCloseMinutesBefore(cfg.bookingCloseMinutesBefore?.toString() ?? '');
      setCancelFreeCutoffMinutes(cfg.cancelFreeCutoffMinutes?.toString() ?? '');
      setJitsiOpenMin(cfg.jitsiJoinOpenMinutesBefore?.toString() ?? '');
      setJitsiCloseMin(cfg.jitsiJoinCloseMinutesAfter?.toString() ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load academy settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated' || profile?.role !== 'ADMIN') return;
    void load();
  }, [authStatus, profile?.role, load]);

  const toNullableInt = (raw: string): number | null => {
    const trimmed = raw.trim();
    return trimmed === '' ? null : Number(trimmed);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/admin/academy/config', {
        method: 'PATCH',
        body: {
          academyName: academyName.trim(),
          timezone: timezone.trim(),
          weekStartDay,
          maxBookingsPerWeek: Number(maxBookingsPerWeek),
          bookingOpenDaysAhead: toNullableInt(bookingOpenDaysAhead),
          bookingCloseMinutesBefore: toNullableInt(bookingCloseMinutesBefore),
          cancelFreeCutoffMinutes: toNullableInt(cancelFreeCutoffMinutes),
          jitsiJoinOpenMinutesBefore: toNullableInt(jitsiOpenMin),
          jitsiJoinCloseMinutesAfter: toNullableInt(jitsiCloseMin),
        },
      });
      setNotice('Academy configuration saved and recorded in audit log.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Configuration"
        title="Academy Settings"
        description="Configure confirmed academy parameters. Optional TBD policies remain null until explicitly approved by the academy owner."
      />

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {loading && !config ? (
        <LoadingState label="Loading academy configuration..." />
      ) : !config ? (
        <ErrorState message={error || 'Configuration unavailable.'} onRetry={load} />
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <SurfaceCard className="p-6">
            <h2 className="font-editorial mb-4 text-xl font-bold text-[#1F1A17]">
              Academy Identity & Timezone
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <InputField label="Academy Name">
                <input
                  required
                  value={academyName}
                  onChange={(e) => setAcademyName(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
              <InputField label="IANA Timezone (TBD-01)" hint="Evaluates weekly quota boundaries">
                <input
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="Asia/Kolkata"
                  className={controlClassName}
                />
              </InputField>
              <InputField label="Academy Week Start (TBD-01)">
                <select
                  value={weekStartDay}
                  onChange={(e) => setWeekStartDay(e.target.value as WeekStartDay)}
                  className={controlClassName}
                >
                  {(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as WeekStartDay[]).map(
                    (d) => (
                      <option key={d} value={d}>{d}</option>
                    ),
                  )}
                </select>
              </InputField>
            </div>
          </SurfaceCard>

          <SurfaceCard className="p-6">
            <h2 className="font-editorial mb-4 text-xl font-bold text-[#1F1A17]">
              Booking & Cancellation Policies
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <InputField label="Max Bookings / Week (BR-001)">
                <input
                  type="number"
                  min={1}
                  required
                  value={maxBookingsPerWeek}
                  onChange={(e) => setMaxBookingsPerWeek(Number(e.target.value))}
                  className={controlClassName}
                />
              </InputField>
              <InputField label="Open Days Ahead (TBD-06)" hint="Blank = not enforced">
                <input
                  type="number"
                  min={0}
                  value={bookingOpenDaysAhead}
                  onChange={(e) => setBookingOpenDaysAhead(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
              <InputField label="Close Min Before (TBD-06)" hint="Blank = not enforced">
                <input
                  type="number"
                  min={0}
                  value={bookingCloseMinutesBefore}
                  onChange={(e) => setBookingCloseMinutesBefore(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
              <InputField label="Cancel Cutoff Min (TBD-04)" hint="Blank = pending confirmation">
                <input
                  type="number"
                  min={0}
                  value={cancelFreeCutoffMinutes}
                  onChange={(e) => setCancelFreeCutoffMinutes(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
            </div>
          </SurfaceCard>

          <SurfaceCard className="p-6">
            <h2 className="font-editorial mb-4 text-xl font-bold text-[#1F1A17]">
              Live Class Join Windows (8x8 JaaS)
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <InputField label="Open Minutes Before Start (TBD-08)" hint="Blank = env default (15m)">
                <input
                  type="number"
                  min={0}
                  value={jitsiOpenMin}
                  onChange={(e) => setJitsiOpenMin(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
              <InputField label="Grace Minutes After End (TBD-08)" hint="Blank = env default (30m)">
                <input
                  type="number"
                  min={0}
                  value={jitsiCloseMin}
                  onChange={(e) => setJitsiCloseMin(e.target.value)}
                  className={controlClassName}
                />
              </InputField>
            </div>
          </SurfaceCard>

          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              Save Settings
            </Button>
          </div>
        </form>
      )}
    </CrmShell>
  );
}
