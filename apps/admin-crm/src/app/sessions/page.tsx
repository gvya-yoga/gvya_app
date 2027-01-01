'use client';

import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Plus,
  Calendar as CalendarIcon,
  List,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Layers,
  Check,
} from 'lucide-react';
import type { ClassLevel, ClassMode, PaginatedResponse } from '@gvya/shared-types';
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
import {
  formatDate,
  formatTime,
  fromLocalDateTimeInputToIso,
  toLocalDateTimeInput,
} from '@/lib/format';

interface SessionRow {
  id: string;
  templateId: string | null;
  templateTitle?: string | null;
  title: string;
  description: string | null;
  category: string | null;
  level: ClassLevel;
  mode: ClassMode;
  locationLabel: string | null;
  instructor: { id: string; fullName: string };
  startsAtUtc: string;
  endsAtUtc: string;
  capacity: number;
  bookedCount: number;
  remainingCapacity: number;
  status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
}

interface TemplateRow {
  id: string;
  title: string;
  category: string | null;
  level: ClassLevel;
  defaultMode: ClassMode;
  defaultDurationMinutes: number;
  defaultCapacity: number;
  description: string | null;
  isActive: boolean;
  _count?: { sessions: number };
}

interface InstructorOption {
  userId: string;
  user: { id: string; fullName: string };
  isActive: boolean;
}

interface SessionImpact {
  sessionId: string;
  title: string;
  status: string;
  capacity: number;
  activeBookingsCount: number;
  affectedBookings: Array<{
    id: string;
    user: { id: string; fullName: string; email: string | null };
  }>;
}

interface SavedCustomSessionSnapshot {
  title: string;
  description: string;
  category: string;
  level: ClassLevel;
  defaultMode: ClassMode;
  defaultDurationMinutes: number;
  defaultCapacity: number;
}

const WEEKDAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

const toolbarControlClassName =
  'h-8 shrink-0 rounded-md border border-[#D5C9B9] bg-white px-2.5 text-xs text-[#1F1A17] placeholder:text-[#8D847A] focus:border-[#8C2D19] focus:outline-none focus:ring-2 focus:ring-[#8C2D19]/15';

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function buildLocalDateTimeString(day: Date, hour: number, minute: number): string {
  return `${day.getFullYear()}-${pad2(day.getMonth() + 1)}-${pad2(day.getDate())}T${pad2(hour)}:${pad2(minute)}`;
}

function addMinutesToLocalDateTime(localDt: string, minutes: number): string {
  const parsed = new Date(localDt);
  if (Number.isNaN(parsed.getTime())) return localDt;
  parsed.setMinutes(parsed.getMinutes() + minutes);
  return toLocalDateTimeInput(parsed.toISOString());
}

function computeDurationMinutes(startLocal: string, endLocal: string): number {
  const s = new Date(startLocal).getTime();
  const e = new Date(endLocal).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 60;
  return Math.max(1, Math.round((e - s) / 60_000));
}

function SessionsContent() {
  const { status: authStatus, profile } = useAuth();
  const isAdmin = profile?.role === 'ADMIN';
  const searchParams = useSearchParams();
  const initialInstructor = searchParams.get('instructorId') || '';

  // Default to Month view on open
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day' | 'list' | 'templates'>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [statusFilter, setStatusFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [instructorFilter, setInstructorFilter] = useState(initialInstructor);
  const [searchFilter, setSearchFilter] = useState('');

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [instructors, setInstructors] = useState<InstructorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warningNotice, setWarningNotice] = useState<string | null>(null);

  // Create/Edit Session modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionRow | null>(null);
  const [impact, setImpact] = useState<SessionImpact | null>(null);
  const [formTemplateId, setFormTemplateId] = useState('');
  const [selectedTemplateLabel, setSelectedTemplateLabel] = useState<string | null>(null);
  const [autofillLoading, setAutofillLoading] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formLevel, setFormLevel] = useState<ClassLevel>('OPEN');
  const [formInstructorId, setFormInstructorId] = useState('');
  const [formMode, setFormMode] = useState<ClassMode>('ONLINE');
  const [formLocation, setFormLocation] = useState('');
  const [formStart, setFormStart] = useState('');
  const [formEnd, setFormEnd] = useState('');
  const [formCapacity, setFormCapacity] = useState(15);
  const [formStatus, setFormStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');
  const [saving, setSaving] = useState(false);

  // Create/Edit Template modal
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateRow | null>(null);
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState('');
  const [tplLevel, setTplLevel] = useState<ClassLevel>('OPEN');
  const [tplMode, setTplMode] = useState<ClassMode>('ONLINE');
  const [tplDuration, setTplDuration] = useState(60);
  const [tplCapacity, setTplCapacity] = useState(15);
  const [tplDesc, setTplDesc] = useState('');
  const [tplError, setTplError] = useState<string | null>(null);

  // Post-save "Save as reusable template?" modal (only after custom session succeeds)
  const [saveAsTplSnapshot, setSaveAsTplSnapshot] = useState<SavedCustomSessionSnapshot | null>(null);
  const [saveAsTplName, setSaveAsTplName] = useState('');
  const [saveAsTplBusy, setSaveAsTplBusy] = useState(false);

  // Cancel modal with impact preview
  const [cancelTarget, setCancelTarget] = useState<SessionRow | null>(null);
  const [cancelImpact, setCancelImpact] = useState<SessionImpact | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const activeTemplates = useMemo(
    () => templates.filter((t) => t.isActive),
    [templates],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isAdmin) {
        const [sesRes, tplRes, instRes] = await Promise.all([
          apiRequest<PaginatedResponse<SessionRow>>('/admin/classes/sessions', {
            query: {
              limit: 100,
              status: statusFilter || undefined,
              mode: modeFilter || undefined,
              instructorId: instructorFilter || undefined,
              search: searchFilter.trim() || undefined,
            },
          }),
          apiRequest<TemplateRow[]>('/admin/classes/templates'),
          apiRequest<{ items: InstructorOption[] }>('/admin/instructors'),
        ]);
        setSessions(sesRes.items);
        setTemplates(tplRes);
        setInstructors(instRes.items.filter((i) => i.isActive));
      } else {
        // Instructor sees only their own assigned sessions
        const raw = await apiRequest<
          Array<{
            id: string;
            templateId: string | null;
            title?: string | null;
            description?: string | null;
            category?: string | null;
            level?: ClassLevel | null;
            mode: ClassMode;
            locationLabel: string | null;
            startsAtUtc: string;
            endsAtUtc: string;
            capacity: number;
            status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
            template?: {
              title: string;
              description: string | null;
              category: string | null;
              level: ClassLevel;
            } | null;
            _count: { bookings: number };
          }>
        >('/instructor/sessions');
        const mapped = raw.map((s) => ({
          id: s.id,
          templateId: s.templateId,
          templateTitle: s.template?.title ?? null,
          title: s.title ?? s.template?.title ?? 'Yoga Class',
          description: s.description ?? s.template?.description ?? null,
          category: s.category ?? s.template?.category ?? null,
          level: s.level ?? s.template?.level ?? 'OPEN',
          mode: s.mode,
          locationLabel: s.locationLabel,
          instructor: { id: profile!.id, fullName: profile!.fullName },
          startsAtUtc: s.startsAtUtc,
          endsAtUtc: s.endsAtUtc,
          capacity: s.capacity,
          bookedCount: s._count.bookings,
          remainingCapacity: Math.max(0, s.capacity - s._count.bookings),
          status: s.status,
        }));
        const q = searchFilter.trim().toLowerCase();
        setSessions(
          mapped.filter((s) => {
            if (statusFilter && s.status !== statusFilter) return false;
            if (modeFilter && s.mode !== modeFilter) return false;
            if (
              q &&
              !s.title.toLowerCase().includes(q) &&
              !(s.category ?? '').toLowerCase().includes(q)
            ) {
              return false;
            }
            return true;
          }),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sessions.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, statusFilter, modeFilter, instructorFilter, searchFilter, profile]);

  useEffect(() => {
    if (authStatus === 'authenticated' && profile) void load();
  }, [authStatus, load, profile]);

  const refreshTemplates = useCallback(async () => {
    if (!isAdmin) return;
    const tplRes = await apiRequest<TemplateRow[]>('/admin/classes/templates');
    setTemplates(tplRes);
  }, [isAdmin]);

  const openScheduleForDate = (day: Date, presetTemplate?: TemplateRow) => {
    const cleanDay = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    setSelectedDate(cleanDay);
    setEditingSession(null);
    setImpact(null);

    const startLocal = buildLocalDateTimeString(cleanDay, 9, 0);
    const duration = presetTemplate?.defaultDurationMinutes ?? 60;
    const endLocal = addMinutesToLocalDateTime(startLocal, duration);

    setFormTemplateId(presetTemplate?.id ?? '');
    setSelectedTemplateLabel(presetTemplate?.title ?? null);
    setFormTitle(presetTemplate?.title ?? '');
    setFormDescription(presetTemplate?.description ?? '');
    setFormCategory(presetTemplate?.category ?? '');
    setFormLevel(presetTemplate?.level ?? 'OPEN');
    setFormInstructorId(instructors[0]?.userId ?? '');
    setFormMode(presetTemplate?.defaultMode ?? 'ONLINE');
    setFormLocation('');
    setFormStart(startLocal);
    setFormEnd(endLocal);
    setFormCapacity(presetTemplate?.defaultCapacity ?? 15);
    setFormStatus('DRAFT');
    setSessionModalOpen(true);
  };

  const handleSelectTemplateForSession = async (templateId: string) => {
    setFormTemplateId(templateId);
    if (!templateId) {
      setSelectedTemplateLabel(null);
      return;
    }

    setAutofillLoading(true);
    try {
      const tpl = await apiRequest<TemplateRow>(`/admin/classes/templates/${templateId}`);
      setSelectedTemplateLabel(tpl.title);
      setFormTitle(tpl.title);
      setFormDescription(tpl.description ?? '');
      setFormCategory(tpl.category ?? '');
      setFormLevel(tpl.level);
      setFormMode(tpl.defaultMode);
      setFormCapacity(tpl.defaultCapacity);
      if (formStart) {
        setFormEnd(addMinutesToLocalDateTime(formStart, tpl.defaultDurationMinutes));
      }
    } catch {
      const fallback = templates.find((t) => t.id === templateId);
      if (fallback) {
        setSelectedTemplateLabel(fallback.title);
        setFormTitle(fallback.title);
        setFormDescription(fallback.description ?? '');
        setFormCategory(fallback.category ?? '');
        setFormLevel(fallback.level);
        setFormMode(fallback.defaultMode);
        setFormCapacity(fallback.defaultCapacity);
        if (formStart) {
          setFormEnd(addMinutesToLocalDateTime(formStart, fallback.defaultDurationMinutes));
        }
      }
    } finally {
      setAutofillLoading(false);
    }
  };

  const openEditSession = async (s: SessionRow) => {
    setEditingSession(s);
    setSelectedDate(new Date(s.startsAtUtc));
    setFormTemplateId(s.templateId ?? '');
    setSelectedTemplateLabel(s.templateTitle ?? null);
    setFormTitle(s.title);
    setFormDescription(s.description ?? '');
    setFormCategory(s.category ?? '');
    setFormLevel(s.level);
    setFormInstructorId(s.instructor.id);
    setFormMode(s.mode);
    setFormLocation(s.locationLabel ?? '');
    setFormStart(toLocalDateTimeInput(s.startsAtUtc));
    setFormEnd(toLocalDateTimeInput(s.endsAtUtc));
    setFormCapacity(s.capacity);
    setFormStatus(s.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT');
    setImpact(null);
    setSessionModalOpen(true);
    try {
      const imp = await apiRequest<SessionImpact>(`/admin/classes/sessions/${s.id}/impact`);
      setImpact(imp);
    } catch {
      // Keep modal open even if impact preview fetch fails.
    }
  };

  const handleSaveSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setError('Session title is required.');
      return;
    }
    setSaving(true);
    setError(null);
    setWarningNotice(null);

    const payload = {
      ...(formTemplateId ? { templateId: formTemplateId } : {}),
      title: formTitle.trim(),
      description: formDescription.trim() || undefined,
      category: formCategory.trim() || undefined,
      level: formLevel,
      instructorId: formInstructorId,
      mode: formMode,
      locationLabel: formMode === 'OFFLINE' ? formLocation.trim() || undefined : undefined,
      startsAtUtc: fromLocalDateTimeInputToIso(formStart),
      endsAtUtc: fromLocalDateTimeInputToIso(formEnd),
      capacity: Number(formCapacity),
      status: formStatus,
    };

    try {
      if (editingSession) {
        await apiRequest(`/admin/classes/sessions/${editingSession.id}`, {
          method: 'PATCH',
          body: payload,
        });
        setNotice(
          selectedTemplateLabel
            ? `Session updated. Original template "${selectedTemplateLabel}" was not modified.`
            : 'Session updated and recorded in audit log.',
        );
        setSessionModalOpen(false);
        await load();
      } else {
        await apiRequest('/admin/classes/sessions', {
          method: 'POST',
          body: payload,
        });
        setSessionModalOpen(false);
        setNotice(`Session "${formTitle.trim()}" scheduled successfully.`);
        await load();

        // Offer to save custom session details as a reusable template ONLY after session save succeeded
        if (!formTemplateId) {
          const snapshot: SavedCustomSessionSnapshot = {
            title: formTitle.trim(),
            description: formDescription.trim(),
            category: formCategory.trim(),
            level: formLevel,
            defaultMode: formMode,
            defaultDurationMinutes: computeDurationMinutes(formStart, formEnd),
            defaultCapacity: Number(formCapacity),
          };
          setSaveAsTplSnapshot(snapshot);
          setSaveAsTplName(snapshot.title);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save session.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustomAsTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!saveAsTplSnapshot || !saveAsTplName.trim()) return;
    setSaveAsTplBusy(true);
    try {
      await apiRequest('/admin/classes/templates', {
        method: 'POST',
        body: {
          title: saveAsTplName.trim(),
          description: saveAsTplSnapshot.description || undefined,
          category: saveAsTplSnapshot.category || undefined,
          level: saveAsTplSnapshot.level,
          defaultMode: saveAsTplSnapshot.defaultMode,
          defaultDurationMinutes: saveAsTplSnapshot.defaultDurationMinutes,
          defaultCapacity: saveAsTplSnapshot.defaultCapacity,
        },
      });
      await refreshTemplates();
      setNotice(
        `Session remains scheduled, and "${saveAsTplName.trim()}" is now saved as a reusable template.`,
      );
      setSaveAsTplSnapshot(null);
    } catch (err) {
      // Preserve the scheduled session and clearly communicate template creation failure
      setWarningNotice(
        `Your session was scheduled successfully, but saving the reusable template failed: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`,
      );
      setSaveAsTplSnapshot(null);
    } finally {
      setSaveAsTplBusy(false);
    }
  };

  const openCreateTemplate = () => {
    setEditingTemplate(null);
    setTplTitle('');
    setTplCategory('');
    setTplLevel('OPEN');
    setTplMode('ONLINE');
    setTplDuration(60);
    setTplCapacity(15);
    setTplDesc('');
    setTplError(null);
    setTemplateModalOpen(true);
  };

  const openEditTemplate = (t: TemplateRow) => {
    setEditingTemplate(t);
    setTplTitle(t.title);
    setTplCategory(t.category ?? '');
    setTplLevel(t.level);
    setTplMode(t.defaultMode);
    setTplDuration(t.defaultDurationMinutes);
    setTplCapacity(t.defaultCapacity);
    setTplDesc(t.description ?? '');
    setTplError(null);
    setTemplateModalOpen(true);
  };

  const handleSaveTemplate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setTplError(null);
    const body = {
      title: tplTitle.trim(),
      category: tplCategory.trim() || undefined,
      level: tplLevel,
      defaultMode: tplMode,
      defaultDurationMinutes: Number(tplDuration),
      defaultCapacity: Number(tplCapacity),
      description: tplDesc.trim() || undefined,
    };

    try {
      if (editingTemplate) {
        await apiRequest(`/admin/classes/templates/${editingTemplate.id}`, {
          method: 'PATCH',
          body,
        });
        setNotice(
          `Template "${tplTitle.trim()}" updated. Existing scheduled sessions were not altered.`,
        );
      } else {
        await apiRequest('/admin/classes/templates', {
          method: 'POST',
          body,
        });
        setNotice(`Template "${tplTitle.trim()}" saved and available for scheduling.`);
      }
      setTemplateModalOpen(false);
      await refreshTemplates();
    } catch (err) {
      setTplError(err instanceof Error ? err.message : 'Unable to save class template.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTemplateActive = async (t: TemplateRow) => {
    try {
      await apiRequest(`/admin/classes/templates/${t.id}`, {
        method: 'PATCH',
        body: { isActive: !t.isActive },
      });
      setNotice(`Template "${t.title}" ${t.isActive ? 'deactivated' : 'reactivated'}.`);
      await refreshTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update template status.');
    }
  };

  const handleTogglePublish = async (s: SessionRow) => {
    const next = s.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    try {
      await apiRequest(`/admin/classes/sessions/${s.id}`, {
        method: 'PATCH',
        body: { status: next },
      });
      setNotice(`Session "${s.title}" marked ${next}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update session status.');
    }
  };

  const openCancel = async (s: SessionRow) => {
    setCancelTarget(s);
    setCancelReason('');
    setCancelImpact(null);
    try {
      const imp = await apiRequest<SessionImpact>(`/admin/classes/sessions/${s.id}/impact`);
      setCancelImpact(imp);
    } catch {
      // Leave null if unable to fetch preview.
    }
  };

  const confirmCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim()) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ cancelledBookingsCount: number }>(
        `/admin/classes/sessions/${cancelTarget.id}/cancel`,
        { method: 'POST', body: { reason: cancelReason.trim() } },
      );
      setNotice(
        `Session cancelled. ${res.cancelledBookingsCount} confirmed booking(s) transitioned to CANCELLED_BY_ACADEMY.`,
      );
      setCancelTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel session.');
    } finally {
      setSaving(false);
    }
  };

  const today = useMemo(() => new Date(), []);

  const calendarDays = useMemo(() => {
    const start = new Date(cursorDate);
    if (viewMode === 'day') {
      start.setHours(0, 0, 0, 0);
      return [start];
    }
    if (viewMode === 'week') {
      const diff = (start.getDay() + 6) % 7; // Monday start
      start.setDate(start.getDate() - diff);
      start.setHours(0, 0, 0, 0);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    // Month grid: always render full weeks (35 or 42 cells) covering every day of the month
    const first = new Date(start.getFullYear(), start.getMonth(), 1);
    const last = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    const leading = (first.getDay() + 6) % 7; // Mon=0 ... Sun=6
    const totalNeeded = leading + last.getDate();
    const cellCount = totalNeeded > 35 ? 42 : 35;
    const gridStart = new Date(start.getFullYear(), start.getMonth(), 1 - leading);
    return Array.from({ length: cellCount }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [cursorDate, viewMode]);

  const shiftCalendar = (dir: -1 | 1) => {
    const next = new Date(cursorDate);
    if (viewMode === 'day') {
      next.setDate(next.getDate() + dir);
      setSelectedDate(new Date(next));
    } else if (viewMode === 'week') {
      next.setDate(next.getDate() + dir * 7);
    } else {
      next.setDate(1);
      next.setMonth(next.getMonth() + dir);
    }
    setCursorDate(next);
  };

  const jumpToToday = () => {
    const now = new Date();
    setCursorDate(now);
    setSelectedDate(now);
  };

  const sessionsByDayKey = useMemo(() => {
    const map = new Map<string, SessionRow[]>();
    for (const s of sessions) {
      const key = formatDateKey(new Date(s.startsAtUtc));
      const existing = map.get(key);
      if (existing) existing.push(s);
      else map.set(key, [s]);
    }
    return map;
  }, [sessions]);

  const calendarTitle =
    viewMode === 'month'
      ? cursorDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
      : viewMode === 'week'
        ? `Week of ${formatDate(calendarDays[0].toISOString())}`
        : formatDate(cursorDate.toISOString());

  return (
    <CrmShell>
      <PageHeader
        eyebrow="Scheduling"
        title={isAdmin ? 'Sessions & Calendar' : 'My Assigned Sessions'}
        className="!mb-3 !pb-3"
        actions={
          isAdmin ? (
            <>
              <Button variant="outline" size="sm" onClick={openCreateTemplate}>
                <Layers className="h-4 w-4" />
                New Template
              </Button>
              <Button
                size="sm"
                onClick={() => openScheduleForDate(selectedDate)}
                disabled={instructors.length === 0}
              >
                <Plus className="h-4 w-4" />
                Schedule Session
              </Button>
            </>
          ) : undefined
        }
      />

      {notice && <Banner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {warningNotice && (
        <Banner tone="warning" message={warningNotice} onDismiss={() => setWarningNotice(null)} />
      )}
      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {/* View Toggle & Consistent Filters */}
      <SurfaceCard className="mb-3 p-2.5">
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto">
          <div className="flex shrink-0 items-center gap-1.5">
            {(
              [
                ['month', 'Month', CalendarIcon],
                ['week', 'Week', CalendarIcon],
                ['day', 'Day', CalendarIcon],
                ['list', 'Directory', List],
              ] as const
            ).map(([key, label, Icon]) => (
              <Button
                key={key}
                size="sm"
                className="h-8 whitespace-nowrap px-2.5"
                variant={viewMode === key ? 'primary' : 'secondary'}
                onClick={() => setViewMode(key)}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Button>
            ))}
            {isAdmin && (
              <Button
                size="sm"
                className="h-8 whitespace-nowrap px-2.5"
                variant={viewMode === 'templates' ? 'primary' : 'secondary'}
                onClick={() => setViewMode('templates')}
              >
                <Layers className="h-3.5 w-3.5" />
                Templates ({activeTemplates.length})
              </Button>
            )}
          </div>

          {viewMode !== 'templates' && (
            <>
              <div className="mx-1 h-5 w-px shrink-0 bg-[#E8DFD3]" aria-hidden="true" />
              <div className="flex flex-1 flex-nowrap items-center gap-2">
                <input
                  type="search"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Search title or category..."
                  className={`${toolbarControlClassName} w-44 min-w-[140px] flex-1 max-w-[220px]`}
                  aria-label="Search sessions"
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={toolbarControlClassName}
                  aria-label="Filter session status"
                >
                  <option value="">All statuses</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  className={toolbarControlClassName}
                  aria-label="Filter session mode"
                >
                  <option value="">All modes</option>
                  <option value="ONLINE">Online</option>
                  <option value="OFFLINE">Offline</option>
                </select>
                {isAdmin && (
                  <select
                    value={instructorFilter}
                    onChange={(e) => setInstructorFilter(e.target.value)}
                    className={toolbarControlClassName}
                    aria-label="Filter by instructor"
                  >
                    <option value="">All instructors</option>
                    {instructors.map((i) => (
                      <option key={i.userId} value={i.userId}>
                        {i.user.fullName}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </>
          )}
        </div>
      </SurfaceCard>

      {loading && sessions.length === 0 && templates.length === 0 ? (
        <LoadingState label="Loading class schedule..." />
      ) : error && sessions.length === 0 && viewMode !== 'templates' ? (
        <ErrorState message={error} onRetry={load} />
      ) : viewMode === 'templates' ? (
        templates.length === 0 ? (
          <EmptyState
            title="No session templates yet"
            description="Create reusable templates to autofill title, description, level, mode, duration, and capacity when scheduling."
            action={
              <Button size="sm" onClick={openCreateTemplate}>
                <Plus className="h-4 w-4" />
                Create First Template
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {templates.map((t) => (
              <SurfaceCard
                key={t.id}
                className={`flex flex-col p-5 ${t.isActive ? '' : 'opacity-70'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-editorial text-lg font-bold text-[#1F1A17]">{t.title}</h2>
                    <p className="text-xs text-[#8D847A]">
                      {t.category || 'General'} • {t.level}
                    </p>
                  </div>
                  <StatusBadge tone={t.isActive ? 'success' : 'default'}>
                    {t.isActive ? 'Active' : 'Inactive'}
                  </StatusBadge>
                </div>
                {t.description && (
                  <p className="mt-2.5 text-xs text-[#6B6259] line-clamp-3">{t.description}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-[#6B6259]">
                  <StatusBadge tone={toneForStatus(t.defaultMode)}>{t.defaultMode}</StatusBadge>
                  <span>{t.defaultDurationMinutes} min</span>
                  <span>• Cap {t.defaultCapacity}</span>
                  <span>• {t._count?.sessions ?? 0} session(s)</span>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-end gap-1.5 border-t border-[#ECE4D9] pt-4">
                  {t.isActive && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openScheduleForDate(selectedDate, t)}
                      disabled={instructors.length === 0}
                    >
                      Use Template
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => openEditTemplate(t)}>
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleToggleTemplateActive(t)}
                  >
                    {t.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </SurfaceCard>
            ))}
          </div>
        )
      ) : viewMode === 'month' || viewMode === 'week' || viewMode === 'day' ? (
        <SurfaceCard className="overflow-hidden">
          <div className="max-h-[calc(100vh-16.5rem)] overflow-y-auto overflow-x-hidden lg:max-h-[calc(100vh-13.5rem)]">
            {/* Sticky Month / Navigation Header */}
            <div className="sticky top-0 z-20 flex items-center justify-between border-b border-[#ECE4D9] bg-white px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => shiftCalendar(-1)}
                  aria-label={`Previous ${viewMode}`}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => shiftCalendar(1)}
                  aria-label={`Next ${viewMode}`}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <h2 className="font-editorial ml-1 text-lg font-bold text-[#1F1A17] sm:text-xl">
                  {calendarTitle}
                </h2>
              </div>
              <Button variant="secondary" size="sm" onClick={jumpToToday}>
                Today
              </Button>
            </div>

            {/* Sticky Weekday Header (Monday - Sunday) */}
            {viewMode !== 'day' && (
              <div className="sticky top-[57px] z-20 grid grid-cols-7 border-b border-[#E8DFD3] bg-[#F5EFE6]">
                {WEEKDAY_LABELS.map((label) => (
                  <div
                    key={label}
                    className="px-2 py-2 text-center text-[11px] font-semibold tracking-[0.08em] text-[#6B6259]"
                  >
                    {label}
                  </div>
                ))}
              </div>
            )}

            {/* Scrollable Calendar Grid Body */}
            <div
              className={`grid ${
                viewMode === 'day' ? 'grid-cols-1' : 'grid-cols-7'
              } bg-[#ECE4D9] gap-px`}
            >
              {calendarDays.map((day) => {
                const key = formatDateKey(day);
                const daySessions = sessionsByDayKey.get(key) ?? [];
                const isCurrentMonth = day.getMonth() === cursorDate.getMonth();
                const isToday = isSameCalendarDay(day, today);
                const isSelected = isSameCalendarDay(day, selectedDate);

                return (
                  <div
                    key={key}
                    role="button"
                    tabIndex={0}
                    data-date={key}
                    aria-label={`Select date ${formatDate(day.toISOString())}`}
                    onClick={() => {
                      setSelectedDate(new Date(day));
                      if (isAdmin) openScheduleForDate(day);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDate(new Date(day));
                        if (isAdmin) openScheduleForDate(day);
                      }
                    }}
                    className={`group flex flex-col p-2 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#8C2D19] ${
                      viewMode === 'day'
                        ? 'min-h-[280px] p-4'
                        : viewMode === 'week'
                          ? 'min-h-[220px]'
                          : 'min-h-[118px] sm:min-h-[132px]'
                    } ${
                      isSelected
                        ? 'bg-[#F4E4DD]/55 ring-2 ring-inset ring-[#8C2D19]'
                        : viewMode === 'month' && !isCurrentMonth
                          ? 'bg-[#FAF6F0]/80 text-[#8D847A] hover:bg-[#F5EFE6]'
                          : 'bg-white hover:bg-[#FAF6F0]'
                    } ${isAdmin ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold ${
                          isToday
                            ? 'bg-[#8C2D19] text-white'
                            : isSelected
                              ? 'text-[#722312]'
                              : viewMode === 'month' && !isCurrentMonth
                                ? 'text-[#8D847A]'
                                : 'text-[#1F1A17]'
                        }`}
                      >
                        {day.getDate()}
                      </span>
                      {isAdmin && (
                        <span className="hidden text-[10px] font-medium text-[#8C2D19] group-hover:inline">
                          + Add
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      {daySessions.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(new Date(s.startsAtUtc));
                            if (isAdmin) {
                              void openEditSession(s);
                            }
                          }}
                          className={`block w-full rounded border px-1.5 py-1 text-left text-[11px] leading-tight transition-colors ${
                            s.status === 'CANCELLED'
                              ? 'border-[#EBC6C6] bg-[#FBECEB] text-[#9B2222] line-through'
                              : s.status === 'DRAFT'
                                ? 'border-[#EBD6AE] bg-[#FBF3E4] text-[#8A5A12] hover:border-[#8C2D19]'
                                : 'border-[#E6C9BC] bg-[#F5EFE6] text-[#1F1A17] hover:border-[#8C2D19] hover:bg-[#F4E4DD]'
                          }`}
                        >
                          <div className="truncate font-semibold">{s.title}</div>
                          <div className="truncate text-[10px] text-[#6B6259]">
                            {formatTime(s.startsAtUtc)} • {s.bookedCount}/{s.capacity}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </SurfaceCard>
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No sessions found"
          description="Schedule your first class session or adjust your filters."
        />
      ) : (
        <SurfaceCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#ECE4D9] bg-[#FAF6F0] text-[11px] uppercase tracking-[0.06em] text-[#6B6259]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Session</th>
                  <th className="px-5 py-3 font-semibold">Schedule</th>
                  <th className="px-5 py-3 font-semibold">Instructor</th>
                  <th className="px-5 py-3 font-semibold">Mode</th>
                  <th className="px-5 py-3 font-semibold">Capacity</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE4D9]">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAF6F0]/60">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#1F1A17]">{s.title}</div>
                      <div className="text-xs text-[#8D847A]">
                        {s.category || 'General'} • {s.level}
                        {s.templateTitle ? ` • From: ${s.templateTitle}` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#1F1A17]">
                      <div>{formatDate(s.startsAtUtc)}</div>
                      <div className="text-[#6B6259]">
                        {formatTime(s.startsAtUtc)} – {formatTime(s.endsAtUtc)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-[#6B6259]">{s.instructor.fullName}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={toneForStatus(s.mode)}>{s.mode}</StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#1F1A17]">
                      {s.bookedCount} / {s.capacity}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={toneForStatus(s.status)}>{s.status}</StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Link href={`/attendance?sessionId=${s.id}`}>
                          <Button variant="ghost" size="sm">
                            Attendance
                          </Button>
                        </Link>
                        {isAdmin && s.status !== 'CANCELLED' && (
                          <>
                            <Button variant="outline" size="sm" onClick={() => openEditSession(s)}>
                              Edit
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleTogglePublish(s)}
                            >
                              {s.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                            </Button>
                            <Button variant="danger" size="sm" onClick={() => openCancel(s)}>
                              Cancel
                            </Button>
                          </>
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

      {/* Session Create / Edit Modal */}
      <Modal
        open={sessionModalOpen}
        title={editingSession ? 'Edit Class Session' : 'Schedule Session'}
        description={
          editingSession
            ? 'Changes apply only to this session and never modify its source template.'
            : `Scheduling for ${formatDate(selectedDate.toISOString())}. Times are saved in UTC.`
        }
        onClose={() => setSessionModalOpen(false)}
        maxWidth="max-w-xl"
      >
        {editingSession && impact && impact.activeBookingsCount > 0 && (
          <div className="mb-4 flex items-start gap-2.5 rounded-md border border-[#EBD6AE] bg-[#FBF3E4] p-3 text-xs text-[#8A5A12]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>{impact.activeBookingsCount} active booking(s)</strong> exist for this
              session. Capacity cannot be reduced below {impact.activeBookingsCount}.
            </div>
          </div>
        )}
        <form onSubmit={handleSaveSession} className="space-y-4">
          {!editingSession && (
            <InputField
              label="Session Template (Optional)"
              hint={
                autofillLoading
                  ? 'Autofilling from template...'
                  : 'Pick a saved template to autofill fields, or leave blank to enter custom details.'
              }
            >
              <select
                value={formTemplateId}
                onChange={(e) => void handleSelectTemplateForSession(e.target.value)}
                className={controlClassName}
              >
                <option value="">— Custom session (no template) —</option>
                {activeTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.defaultDurationMinutes} min • {t.defaultMode})
                  </option>
                ))}
              </select>
            </InputField>
          )}

          {selectedTemplateLabel && (
            <div className="flex items-center gap-2 rounded-md border border-[#CEDAC9] bg-[#EFF3ED] px-3 py-2 text-xs text-[#496342]">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>
                Using template: <strong>{selectedTemplateLabel}</strong>. You may customize any
                field below without changing the template.
              </span>
            </div>
          )}

          <InputField label="Session Title">
            <input
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Morning Hatha Alignment"
              className={controlClassName}
            />
          </InputField>

          <InputField label="Description">
            <textarea
              rows={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Session focus, prerequisites, or props needed"
              className={controlClassName}
            />
          </InputField>

          <div className="grid gap-3 sm:grid-cols-2">
            <InputField label="Category">
              <input
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                placeholder="Hatha Yoga"
                className={controlClassName}
              />
            </InputField>
            <InputField label="Difficulty Level">
              <select
                value={formLevel}
                onChange={(e) => setFormLevel(e.target.value as ClassLevel)}
                className={controlClassName}
              >
                <option value="OPEN">Open</option>
                <option value="BEGINNER">Beginner</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="ADVANCED">Advanced</option>
              </select>
            </InputField>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <InputField label="Instructor">
              <select
                required
                value={formInstructorId}
                onChange={(e) => setFormInstructorId(e.target.value)}
                className={controlClassName}
              >
                {instructors.map((i) => (
                  <option key={i.userId} value={i.userId}>
                    {i.user.fullName}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Mode">
              <select
                value={formMode}
                onChange={(e) => setFormMode(e.target.value as ClassMode)}
                className={controlClassName}
              >
                <option value="ONLINE">Online (8x8 JaaS)</option>
                <option value="OFFLINE">Offline (Studio)</option>
              </select>
            </InputField>
          </div>

          {formMode === 'OFFLINE' && (
            <InputField label="Studio Location Label">
              <input
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="Main Shala"
                className={controlClassName}
              />
            </InputField>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <InputField label="Start Time">
              <input
                type="datetime-local"
                required
                value={formStart}
                onChange={(e) => setFormStart(e.target.value)}
                className={controlClassName}
              />
            </InputField>
            <InputField label="End Time">
              <input
                type="datetime-local"
                required
                value={formEnd}
                onChange={(e) => setFormEnd(e.target.value)}
                className={controlClassName}
              />
            </InputField>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <InputField label="Capacity">
              <input
                type="number"
                min={Math.max(1, impact?.activeBookingsCount ?? 1)}
                required
                value={formCapacity}
                onChange={(e) => setFormCapacity(Number(e.target.value))}
                className={controlClassName}
              />
            </InputField>
            <InputField label="Status">
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as 'DRAFT' | 'PUBLISHED')}
                className={controlClassName}
              >
                <option value="DRAFT">Draft (hidden)</option>
                <option value="PUBLISHED">Published</option>
              </select>
            </InputField>
          </div>

          <div className="flex flex-wrap justify-between gap-2 border-t border-[#ECE4D9] pt-3">
            <div>
              {editingSession && editingSession.status !== 'CANCELLED' && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    const target = editingSession;
                    setSessionModalOpen(false);
                    void openCancel(target);
                  }}
                >
                  Cancel Session
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setSessionModalOpen(false)}>
                Close
              </Button>
              <Button type="submit" loading={saving}>
                {editingSession ? 'Save Changes' : 'Schedule Session'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Post-Save Custom Session -> Offer Reusable Template */}
      <Modal
        open={saveAsTplSnapshot !== null}
        title="Save as Reusable Template?"
        description="Your session has been scheduled. Would you like to save these details as a template for future classes?"
        onClose={() => setSaveAsTplSnapshot(null)}
      >
        {saveAsTplSnapshot && (
          <form onSubmit={handleSaveCustomAsTemplate} className="space-y-4">
            <div className="rounded-md border border-[#E8DFD3] bg-[#FAF6F0] p-3 text-xs text-[#6B6259]">
              <p>
                <strong>Mode:</strong> {saveAsTplSnapshot.defaultMode} •{' '}
                <strong>Duration:</strong> {saveAsTplSnapshot.defaultDurationMinutes} min •{' '}
                <strong>Capacity:</strong> {saveAsTplSnapshot.defaultCapacity} •{' '}
                <strong>Level:</strong> {saveAsTplSnapshot.level}
              </p>
            </div>
            <InputField label="Template Name">
              <input
                required
                value={saveAsTplName}
                onChange={(e) => setSaveAsTplName(e.target.value)}
                placeholder="Enter reusable template name"
                className={controlClassName}
              />
            </InputField>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSaveAsTplSnapshot(null)}
              >
                No, Skip
              </Button>
              <Button type="submit" loading={saveAsTplBusy}>
                Save Template
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Create / Edit Template Modal */}
      <Modal
        open={templateModalOpen}
        title={editingTemplate ? 'Edit Session Template' : 'New Session Template'}
        description="Saved templates are stored in PostgreSQL and available whenever you schedule future sessions."
        onClose={() => setTemplateModalOpen(false)}
      >
        {tplError && <Banner tone="error" message={tplError} onDismiss={() => setTplError(null)} />}
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <InputField label="Template Title">
            <input
              required
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              placeholder="Morning Hatha Alignment"
              className={controlClassName}
            />
          </InputField>
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField label="Category">
              <input
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
                placeholder="Hatha Yoga"
                className={controlClassName}
              />
            </InputField>
            <InputField label="Level">
              <select
                value={tplLevel}
                onChange={(e) => setTplLevel(e.target.value as ClassLevel)}
                className={controlClassName}
              >
                <option value="OPEN">Open</option>
                <option value="BEGINNER">Beginner</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="ADVANCED">Advanced</option>
              </select>
            </InputField>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <InputField label="Default Mode">
              <select
                value={tplMode}
                onChange={(e) => setTplMode(e.target.value as ClassMode)}
                className={controlClassName}
              >
                <option value="ONLINE">Online</option>
                <option value="OFFLINE">Offline</option>
              </select>
            </InputField>
            <InputField label="Duration (min)">
              <input
                type="number"
                min={1}
                required
                value={tplDuration}
                onChange={(e) => setTplDuration(Number(e.target.value))}
                className={controlClassName}
              />
            </InputField>
            <InputField label="Capacity">
              <input
                type="number"
                min={1}
                required
                value={tplCapacity}
                onChange={(e) => setTplCapacity(Number(e.target.value))}
                className={controlClassName}
              />
            </InputField>
          </div>
          <InputField label="Description">
            <textarea
              rows={3}
              value={tplDesc}
              onChange={(e) => setTplDesc(e.target.value)}
              className={controlClassName}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTemplateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingTemplate ? 'Save Changes' : 'Create Template'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Session Impact Modal */}
      <Modal
        open={cancelTarget !== null}
        title="Cancel Class Session"
        description="Review booking impact before confirming cancellation."
        onClose={() => setCancelTarget(null)}
      >
        {cancelTarget && (
          <form onSubmit={confirmCancel} className="space-y-4">
            <div className="rounded-md border border-[#EBC6C6] bg-[#FBECEB] p-3.5 text-xs text-[#722312]">
              <p className="font-semibold">
                {cancelTarget.title} — {formatDate(cancelTarget.startsAtUtc)}{' '}
                {formatTime(cancelTarget.startsAtUtc)}
              </p>
              <p className="mt-1">
                {cancelImpact
                  ? `${cancelImpact.activeBookingsCount} confirmed booking(s) will be transitioned to CANCELLED_BY_ACADEMY and freed from the weekly quota.`
                  : 'Loading active booking impact...'}
              </p>
            </div>
            <InputField label="Cancellation Reason (required)">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason recorded in audit log and booking records"
                className={controlClassName}
              />
            </InputField>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
                Keep Session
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

export default function SessionsPage() {
  return (
    <Suspense
      fallback={
        <CrmShell>
          <LoadingState label="Loading sessions..." />
        </CrmShell>
      }
    >
      <SessionsContent />
    </Suspense>
  );
}
