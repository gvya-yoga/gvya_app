export type UserRole = 'CUSTOMER' | 'INSTRUCTOR' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'DELETED';
export type WeekStartDay =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY';
export type MembershipStatus =
  | 'PENDING_PAYMENT'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'EXPIRED'
  | 'CANCELLED';
export type ClassMode = 'ONLINE' | 'OFFLINE';
export type ClassLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'OPEN';
export type ClassSessionStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
export type BookingStatus =
  | 'CONFIRMED'
  | 'CANCELLED_BY_CUSTOMER'
  | 'CANCELLED_BY_ACADEMY'
  | 'ATTENDED'
  | 'NO_SHOW';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
export type AttendanceSource =
  | 'INSTRUCTOR_MANUAL'
  | 'ADMIN_OVERRIDE'
  | 'LIVE_JOIN_EVENT';
export type LiveRoomStatus =
  | 'SCHEDULED'
  | 'OPEN'
  | 'ENDED'
  | 'CLOSED'
  | 'CANCELLED';
export type RecordingStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'READY'
  | 'FAILED'
  | 'EXPIRED'
  | 'DELETED';
export type AnnouncementStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'UNPUBLISHED';
export type AnnouncementAudience =
  | 'ALL_CUSTOMERS'
  | 'ACTIVE_MEMBERS'
  | 'INSTRUCTORS'
  | 'ALL_USERS';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    requestId?: string;
    timestamp?: string;
  };
}

export interface UserSummary {
  id: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  preferredDisplayTimezone: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface AcademyConfigDto {
  academyName: string;
  timezone: string;
  weekStartDay: WeekStartDay;
  maxBookingsPerWeek: number;
  bookingOpenDaysAhead: number | null;
  bookingCloseMinutesBefore: number | null;
  cancelFreeCutoffMinutes: number | null;
  jitsiJoinOpenMinutesBefore: number | null;
  jitsiJoinCloseMinutesAfter: number | null;
}

export interface DashboardSummary {
  timezone: string;
  generatedAtUtc: string;
  metrics: {
    totalCustomers: number;
    activeMembers: number;
    activeInstructors: number;
    upcomingSessions: number;
    todaysSessions: number;
    upcomingBookings: number;
  };
  attendanceOverview: {
    PRESENT: number;
    ABSENT: number;
    LATE: number;
    EXCUSED: number;
  };
  membershipStats: {
    byStatus: Record<string, number>;
    byPlan: Array<{ planId: string; planName: string; activeCount: number }>;
  };
  recentActivity: Array<{
    id: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAtUtc: string;
    actorName: string | null;
  }>;
  alerts: Array<{
    id: string;
    severity: 'info' | 'warning' | 'critical';
    title: string;
    message: string;
    href: string;
  }>;
}
