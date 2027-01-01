import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AttendanceSource,
  AttendanceStatus,
  BookingStatus,
  ClassMode,
  ClassSessionStatus,
  LiveEventSource,
  LiveRoomEventType,
  LiveRoomStatus,
  MembershipStatus,
  Prisma,
  RecordingStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AcademyConfigService } from '../academy-config/academy-config.service';
import { AuditService } from '../audit/audit.service';
import { JitsiTokenService } from './jitsi-token.service';
import {
  JitsiWebhookEventDto,
  ReportParticipantEventDto,
  UpdateLiveRoomSettingsDto,
} from './live-classes.dto';
import {
  RecordingIngestionError,
  RecordingsService,
} from './recordings.service';

export interface JaasWebhookHeaders {
  authorizationHeader?: string;
  jaasSignatureHeader?: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeJaasPayloadForStorage(
  value: unknown,
): Prisma.InputJsonValue {
  const sensitiveKeys = new Set([
    'preauthenticatedlink',
    'downloadurl',
    'signedurl',
    'authorization',
    'token',
    'jwt',
    'secret',
    'signature',
  ]);
  const scrub = (input: unknown): unknown => {
    if (Array.isArray(input)) {
      return input.map(scrub);
    }
    if (input && typeof input === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        if (sensitiveKeys.has(k.toLowerCase())) {
          out[k] = '[REDACTED]';
        } else {
          out[k] = scrub(v);
        }
      }
      return out;
    }
    return input;
  };
  return scrub(value) as Prisma.InputJsonValue;
}

export interface JoinWindowInfo {
  joinOpensAtUtc: string;
  joinClosesAtUtc: string;
  isJoinWindowOpen: boolean;
  openMinutesBefore: number;
  closeMinutesAfter: number;
}

@Injectable()
export class LiveClassesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academyConfig: AcademyConfigService,
    private readonly jitsi: JitsiTokenService,
    private readonly recordings: RecordingsService,
    private readonly audit: AuditService,
  ) {}

  private computeJoinWindow(
    startsAtUtc: Date,
    endsAtUtc: Date,
    configOpenMin: number | null,
    configCloseMin: number | null,
    now: Date,
  ): JoinWindowInfo {
    const openMinutesBefore =
      configOpenMin ?? this.jitsi.getDefaultJoinOpenMinutesBefore();
    const closeMinutesAfter =
      configCloseMin ?? this.jitsi.getDefaultJoinCloseMinutesAfter();
    const joinOpensAt = new Date(startsAtUtc.getTime() - openMinutesBefore * 60_000);
    const joinClosesAt = new Date(endsAtUtc.getTime() + closeMinutesAfter * 60_000);

    return {
      joinOpensAtUtc: joinOpensAt.toISOString(),
      joinClosesAtUtc: joinClosesAt.toISOString(),
      isJoinWindowOpen: now >= joinOpensAt && now <= joinClosesAt,
      openMinutesBefore,
      closeMinutesAfter,
    };
  }

  private generateRoomSlug(): string {
    return `gvya-${randomBytes(16).toString('hex')}`;
  }

  private async ensureLiveRoom(
    sessionId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const existing = await db.liveRoom.findUnique({ where: { sessionId } });
    if (existing) {
      return existing;
    }

    const roomSlug = this.generateRoomSlug();
    const room = await db.liveRoom.create({
      data: {
        sessionId,
        provider: 'JITSI',
        roomSlug,
        status: LiveRoomStatus.SCHEDULED,
        recordingEnabled: false,
      },
    });
    await db.liveRoomEvent.create({
      data: {
        liveRoomId: room.id,
        eventType: LiveRoomEventType.ROOM_CREATED,
        source: LiveEventSource.INSTRUCTOR_ACTION,
        metadataJson: { provider: 'JITSI' },
        occurredAtUtc: new Date(),
      },
    });
    return room;
  }

  async getProviderStatus() {
    const status = this.jitsi.getConfigurationStatus();
    return {
      provider: status.provider,
      jitsiConfigured: status.configured,
      algorithm: status.algorithm,
      serverUrl: status.serverUrl,
      appIdConfigured: status.appIdConfigured,
      kidConfigured: status.kidConfigured,
      privateKeyConfigured: status.privateKeyConfigured,
      webhookConfigured: status.webhookConfigured,
      webhookAuthMode: status.webhookAuthMode,
    };
  }

  async listCustomerOnlineSessions(viewer: AuthenticatedUser) {
    const now = new Date();
    const config = await this.academyConfig.getConfig();
    const providerStatus = this.jitsi.getConfigurationStatus();

    const sessions = await this.prisma.classSession.findMany({
      where: {
        mode: ClassMode.ONLINE,
        status: ClassSessionStatus.PUBLISHED,
        endsAtUtc: {
          gte: new Date(
            now.getTime() -
              (config.jitsiJoinCloseMinutesAfter ??
                this.jitsi.getDefaultJoinCloseMinutesAfter()) *
                60_000,
          ),
        },
      },
      include: {
        template: true,
        instructor: { select: { id: true, fullName: true } },
        liveRoom: {
          select: {
            id: true,
            status: true,
            recordingEnabled: true,
            recordingConsentNotice: true,
            openedAtUtc: true,
            endedAtUtc: true,
          },
        },
        bookings: {
          where: {
            userId: viewer.id,
            status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
          },
          select: { id: true, status: true, userMembershipId: true },
        },
        recordings: {
          where: { status: RecordingStatus.READY },
          select: { id: true },
        },
        _count: {
          select: {
            bookings: {
              where: {
                status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
              },
            },
          },
        },
      },
      orderBy: { startsAtUtc: 'asc' },
      take: 100,
    });

    const activeMemberships = await this.prisma.userMembership.findMany({
      where: {
        userId: viewer.id,
        status: MembershipStatus.ACTIVE,
      },
      select: { validFromUtc: true, validToUtc: true },
    });

    return {
      jitsiConfigured: providerStatus.configured,
      items: sessions.map((s) => {
        const joinWindow = this.computeJoinWindow(
          s.startsAtUtc,
          s.endsAtUtc,
          config.jitsiJoinOpenMinutesBefore,
          config.jitsiJoinCloseMinutesAfter,
          now,
        );
        const viewerBooking = s.bookings[0] ?? null;
        const hasValidMembership = activeMemberships.some(
          (m) => m.validFromUtc <= s.startsAtUtc && m.validToUtc >= s.startsAtUtc,
        );
        const roomStatus = s.liveRoom?.status ?? LiveRoomStatus.SCHEDULED;

        let ineligibilityReason: string | null = null;
        if (viewer.status !== UserStatus.ACTIVE) {
          ineligibilityReason = 'Your account is not active.';
        } else if (roomStatus === LiveRoomStatus.ENDED || roomStatus === LiveRoomStatus.CLOSED) {
          ineligibilityReason = 'This live class has already ended.';
        } else if (roomStatus === LiveRoomStatus.CANCELLED) {
          ineligibilityReason = 'This live class was cancelled.';
        } else if (!viewerBooking) {
          ineligibilityReason = 'Book this class first to unlock live room access.';
        } else if (!hasValidMembership) {
          ineligibilityReason = 'An active membership covering this session is required.';
        } else if (!joinWindow.isJoinWindowOpen) {
          ineligibilityReason =
            now < new Date(joinWindow.joinOpensAtUtc)
              ? `Live room opens ${joinWindow.openMinutesBefore} minutes before start.`
              : 'The joining window for this session has closed.';
        } else if (!providerStatus.configured) {
          ineligibilityReason = 'Live video service is not currently configured.';
        }

        const isLiveNow =
          roomStatus === LiveRoomStatus.OPEN ||
          (joinWindow.isJoinWindowOpen &&
            now >= s.startsAtUtc &&
            now <= s.endsAtUtc &&
            roomStatus !== LiveRoomStatus.ENDED &&
            roomStatus !== LiveRoomStatus.CANCELLED);

        return {
          sessionId: s.id,
          title: s.title ?? s.template?.title ?? 'Yoga Class',
          description: s.description ?? s.template?.description ?? null,
          category: s.category ?? s.template?.category ?? null,
          level: s.level ?? s.template?.level ?? 'OPEN',
          instructor: s.instructor,
          startsAtUtc: s.startsAtUtc.toISOString(),
          endsAtUtc: s.endsAtUtc.toISOString(),
          capacity: s.capacity,
          bookedCount: s._count.bookings,
          remainingCapacity: Math.max(0, s.capacity - s._count.bookings),
          sessionStatus: s.status,
          liveRoomStatus: roomStatus,
          isLiveNow,
          recordingEnabled: s.liveRoom?.recordingEnabled ?? false,
          recordingConsentNotice: s.liveRoom?.recordingConsentNotice ?? null,
          readyRecordingCount: s.recordings.length,
          viewerBooking: viewerBooking
            ? { id: viewerBooking.id, status: viewerBooking.status }
            : null,
          hasValidMembership,
          joinWindow,
          canJoin: ineligibilityReason === null,
          ineligibilityReason,
        };
      }),
    };
  }

  async getOnlineSessionDetails(sessionId: string, viewer: AuthenticatedUser) {
    const now = new Date();
    const config = await this.academyConfig.getConfig();
    const providerStatus = this.jitsi.getConfigurationStatus();

    const s = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: {
        template: true,
        instructor: { select: { id: true, fullName: true } },
        liveRoom: {
          select: {
            id: true,
            status: true,
            recordingEnabled: true,
            recordingConsentNotice: true,
            openedAtUtc: true,
            endedAtUtc: true,
          },
        },
        bookings: {
          where: {
            userId: viewer.id,
            status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
          },
          select: { id: true, status: true },
        },
        recordings: {
          where: { status: RecordingStatus.READY },
          select: { id: true, title: true, durationSeconds: true, expiresAtUtc: true },
        },
        _count: {
          select: {
            bookings: {
              where: {
                status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
              },
            },
          },
        },
      },
    });

    if (!s || (s.status === ClassSessionStatus.DRAFT && viewer.role === UserRole.CUSTOMER)) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Online class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (s.mode !== ClassMode.ONLINE) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_NOT_ONLINE,
        'This session is an in-person studio class without a live video room.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const joinWindow = this.computeJoinWindow(
      s.startsAtUtc,
      s.endsAtUtc,
      config.jitsiJoinOpenMinutesBefore,
      config.jitsiJoinCloseMinutesAfter,
      now,
    );
    const roomStatus = s.liveRoom?.status ?? LiveRoomStatus.SCHEDULED;
    const isAssignedHost =
      viewer.role === UserRole.ADMIN ||
      (viewer.role === UserRole.INSTRUCTOR && s.instructorId === viewer.id);

    const viewerBooking = s.bookings[0] ?? null;
    const membership = await this.prisma.userMembership.findFirst({
      where: {
        userId: viewer.id,
        status: MembershipStatus.ACTIVE,
        validFromUtc: { lte: s.startsAtUtc },
        validToUtc: { gte: s.startsAtUtc },
      },
      select: { id: true },
    });

    let ineligibilityReason: string | null = null;
    if (viewer.status !== UserStatus.ACTIVE) {
      ineligibilityReason = 'Your account is not active.';
    } else if (s.status === ClassSessionStatus.CANCELLED || roomStatus === LiveRoomStatus.CANCELLED) {
      ineligibilityReason = 'This session has been cancelled.';
    } else if (roomStatus === LiveRoomStatus.ENDED || roomStatus === LiveRoomStatus.CLOSED) {
      ineligibilityReason = 'This live class has already ended.';
    } else if (!isAssignedHost) {
      if (!viewerBooking) {
        ineligibilityReason = 'Book this class first to unlock live room access.';
      } else if (!membership) {
        ineligibilityReason = 'An active membership covering this session is required.';
      } else if (!joinWindow.isJoinWindowOpen) {
        ineligibilityReason =
          now < new Date(joinWindow.joinOpensAtUtc)
            ? `Live room opens ${joinWindow.openMinutesBefore} minutes before start.`
            : 'The joining window for this session has closed.';
      } else if (!providerStatus.configured) {
        ineligibilityReason = 'Live video service is not currently configured.';
      }
    } else if (!providerStatus.configured) {
      ineligibilityReason = 'Live video service is not currently configured.';
    }

    return {
      sessionId: s.id,
      title: s.title ?? s.template?.title ?? 'Yoga Class',
      description: s.description ?? s.template?.description ?? null,
      category: s.category ?? s.template?.category ?? null,
      level: s.level ?? s.template?.level ?? 'OPEN',
      instructor: s.instructor,
      startsAtUtc: s.startsAtUtc.toISOString(),
      endsAtUtc: s.endsAtUtc.toISOString(),
      capacity: s.capacity,
      bookedCount: s._count.bookings,
      remainingCapacity: Math.max(0, s.capacity - s._count.bookings),
      sessionStatus: s.status,
      liveRoomStatus: roomStatus,
      isLiveNow: roomStatus === LiveRoomStatus.OPEN,
      jitsiConfigured: providerStatus.configured,
      recordingEnabled: s.liveRoom?.recordingEnabled ?? false,
      recordingConsentNotice: s.liveRoom?.recordingConsentNotice ?? null,
      readyRecordingCount: s.recordings.length,
      viewerBooking: viewerBooking
        ? { id: viewerBooking.id, status: viewerBooking.status }
        : null,
      hasValidMembership: membership !== null,
      isAssignedHost,
      joinWindow,
      canJoin: ineligibilityReason === null,
      ineligibilityReason,
    };
  }

  /**
   * Issues a short-lived CUSTOMER (non-moderator) Jitsi JWT after enforcing all 7 security checks:
   * 1. Authenticated user (FirebaseAuthGuard)
   * 2. Active user account status
   * 3. Session exists and is PUBLISHED
   * 4. Session mode is ONLINE
   * 5. Confirmed/Attended booking exists for customer & session
   * 6. Active membership covering session.startsAtUtc
   * 7. Within configured join window (AcademyConfig / env TBD-08 fallback)
   */
  async issueCustomerJoinToken(
    sessionId: string,
    user: AuthenticatedUser,
    requestId?: string,
  ) {
    // Defense-in-depth check 2
    if (user.status !== UserStatus.ACTIVE) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Your account is suspended or inactive.',
        HttpStatus.FORBIDDEN,
      );
    }

    const now = new Date();
    const config = await this.academyConfig.getConfig();
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: {
        template: { select: { title: true } },
        liveRoom: true,
      },
    });

    // Check 3: Session exists and published
    if (!session || session.status === ClassSessionStatus.DRAFT) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (session.status === ClassSessionStatus.CANCELLED) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_ROOM_ENDED,
        'This class session has been cancelled.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    // Check 4: Online session
    if (session.mode !== ClassMode.ONLINE) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_NOT_ONLINE,
        'Only online sessions have a Jitsi live room.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    // Check room lifecycle
    if (
      session.liveRoom &&
      (session.liveRoom.status === LiveRoomStatus.ENDED ||
        session.liveRoom.status === LiveRoomStatus.CLOSED ||
        session.liveRoom.status === LiveRoomStatus.CANCELLED)
    ) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_ROOM_ENDED,
        'This live class room is closed.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    // Check 5: Active booking for customer
    const booking = await this.prisma.booking.findFirst({
      where: {
        userId: user.id,
        sessionId: session.id,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
      },
      select: { id: true, status: true },
    });
    if (!booking) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_NOT_BOOKED,
        'You must have a confirmed booking to join this live class.',
        HttpStatus.FORBIDDEN,
      );
    }

    // Check 6: Active membership covering session start
    const membership = await this.prisma.userMembership.findFirst({
      where: {
        userId: user.id,
        status: MembershipStatus.ACTIVE,
        validFromUtc: { lte: session.startsAtUtc },
        validToUtc: { gte: session.startsAtUtc },
      },
      select: { id: true },
    });
    if (!membership) {
      throw new DomainException(
        DomainErrorCode.MEMBERSHIP_INVALID,
        'No active membership covers this session start time.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    // Check 7: Join window
    const window = this.computeJoinWindow(
      session.startsAtUtc,
      session.endsAtUtc,
      config.jitsiJoinOpenMinutesBefore,
      config.jitsiJoinCloseMinutesAfter,
      now,
    );
    if (!window.isJoinWindowOpen) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_WINDOW_CLOSED,
        now < new Date(window.joinOpensAtUtc)
          ? `Live room opens ${window.openMinutesBefore} minutes before the scheduled start.`
          : 'The joining window for this live class has closed.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        {
          joinOpensAtUtc: window.joinOpensAtUtc,
          joinClosesAtUtc: window.joinClosesAtUtc,
        },
      );
    }

    // Provision room (never stores secrets) and verify Jitsi deployment before returning token
    const room = await this.ensureLiveRoom(session.id);

    // Customers ALWAYS receive moderator: false
    const token = this.jitsi.issueRoomToken({
      roomSlug: room.roomSlug,
      userId: user.id,
      displayName: user.fullName,
      email: user.email,
      isModerator: false,
      recordingEnabled: false,
      notBeforeUtc: new Date(window.joinOpensAtUtc),
      expiresAtUtc: new Date(window.joinClosesAtUtc),
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.liveRoomEvent.create({
        data: {
          liveRoomId: room.id,
          userId: user.id,
          eventType: LiveRoomEventType.TOKEN_ISSUED,
          source: LiveEventSource.CLIENT_REPORTED,
          metadataJson: {
            role: UserRole.CUSTOMER,
            moderator: false,
            expiresAtUtc: token.expiresAtUtc,
          },
          occurredAtUtc: now,
        },
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'LIVE_CLASS_TOKEN_ISSUED',
          entityType: 'LIVE_ROOM',
          entityId: room.id,
          metadata: {
            sessionId: session.id,
            moderator: false,
            expiresAtUtc: token.expiresAtUtc,
          },
          requestId: requestId ?? null,
        },
        tx,
      );
    });

    // Note: JWT is returned strictly in response body and never logged.
    return {
      sessionId: session.id,
      sessionTitle: session.title ?? session.template?.title ?? 'Yoga Class',
      liveRoomId: room.id,
      liveRoomStatus: room.status,
      serverUrl: token.serverUrl,
      roomName: token.roomName,
      jwt: token.jwt,
      role: UserRole.CUSTOMER,
      isModerator: false,
      displayName: user.fullName,
      startWithAudioMuted: true,
      startWithVideoMuted: false,
      recordingEnabled: room.recordingEnabled,
      recordingConsentNotice: room.recordingConsentNotice,
      expiresAtUtc: token.expiresAtUtc,
      joinWindow: window,
    };
  }

  /**
   * Issues a short-lived moderator Jitsi JWT to the assigned INSTRUCTOR or ADMIN,
   * transitioning the room status to OPEN.
   */
  async issueInstructorJoinToken(
    sessionId: string,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    if (actor.status !== UserStatus.ACTIVE) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Your account is suspended or inactive.',
        HttpStatus.FORBIDDEN,
      );
    }

    const now = new Date();
    const config = await this.academyConfig.getConfig();
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: {
        template: { select: { title: true } },
        liveRoom: true,
      },
    });

    if (!session) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (session.mode !== ClassMode.ONLINE) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_NOT_ONLINE,
        'Only online sessions can be hosted via Jitsi.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (session.status === ClassSessionStatus.CANCELLED) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_ROOM_ENDED,
        'Cannot host a cancelled session.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (actor.role === UserRole.INSTRUCTOR && session.instructorId !== actor.id) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Instructors may only host sessions assigned to them.',
        HttpStatus.FORBIDDEN,
      );
    }

    const window = this.computeJoinWindow(
      session.startsAtUtc,
      session.endsAtUtc,
      config.jitsiJoinOpenMinutesBefore,
      config.jitsiJoinCloseMinutesAfter,
      now,
    );

    const existingRoom = session.liveRoom ?? (await this.ensureLiveRoom(session.id));
    if (existingRoom.status === LiveRoomStatus.CANCELLED) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_ROOM_ENDED,
        'This live room was cancelled.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const token = this.jitsi.issueRoomToken({
      roomSlug: existingRoom.roomSlug,
      userId: actor.id,
      displayName: actor.fullName,
      email: actor.email,
      isModerator: true,
      recordingEnabled: existingRoom.recordingEnabled,
      notBeforeUtc: now,
      expiresAtUtc: new Date(
        Math.max(
          new Date(window.joinClosesAtUtc).getTime(),
          now.getTime() + this.jitsi.getTokenTtlSeconds() * 1000,
        ),
      ),
    });

    const openedRoom = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveRoom.update({
        where: { id: existingRoom.id },
        data: {
          status: LiveRoomStatus.OPEN,
          hostUserId: actor.id,
          openedAtUtc: existingRoom.openedAtUtc ?? now,
        },
      });

      await tx.liveRoomEvent.createMany({
        data: [
          ...(existingRoom.status !== LiveRoomStatus.OPEN
            ? [
                {
                  liveRoomId: existingRoom.id,
                  userId: actor.id,
                  eventType: LiveRoomEventType.ROOM_OPENED,
                  source: LiveEventSource.INSTRUCTOR_ACTION,
                  metadataJson: { hostRole: actor.role },
                  occurredAtUtc: now,
                },
              ]
            : []),
          {
            liveRoomId: existingRoom.id,
            userId: actor.id,
            eventType: LiveRoomEventType.TOKEN_ISSUED,
            source: LiveEventSource.INSTRUCTOR_ACTION,
            metadataJson: {
              role: actor.role,
              moderator: true,
              expiresAtUtc: token.expiresAtUtc,
            },
            occurredAtUtc: now,
          },
        ],
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'LIVE_CLASS_HOST_TOKEN_ISSUED',
          entityType: 'LIVE_ROOM',
          entityId: existingRoom.id,
          metadata: { sessionId: session.id, expiresAtUtc: token.expiresAtUtc },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });

    return {
      sessionId: session.id,
      sessionTitle: session.title ?? session.template?.title ?? 'Yoga Class',
      liveRoomId: openedRoom.id,
      liveRoomStatus: openedRoom.status,
      serverUrl: token.serverUrl,
      roomName: token.roomName,
      jwt: token.jwt,
      role: actor.role,
      isModerator: true,
      displayName: actor.fullName,
      startWithAudioMuted: false,
      startWithVideoMuted: false,
      recordingEnabled: openedRoom.recordingEnabled,
      recordingConsentNotice: openedRoom.recordingConsentNotice,
      expiresAtUtc: token.expiresAtUtc,
      joinWindow: window,
    };
  }

  async listInstructorOnlineSessions(actor: AuthenticatedUser) {
    const providerStatus = this.jitsi.getConfigurationStatus();
    const sessions = await this.prisma.classSession.findMany({
      where: {
        mode: ClassMode.ONLINE,
        ...(actor.role === UserRole.ADMIN ? {} : { instructorId: actor.id }),
      },
      include: {
        template: true,
        instructor: { select: { id: true, fullName: true } },
        liveRoom: {
          include: {
            participantSessions: { select: { userId: true } },
          },
        },
        recordings: {
          select: { id: true, title: true, status: true },
        },
        _count: {
          select: {
            bookings: {
              where: {
                status: {
                  in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED, BookingStatus.NO_SHOW],
                },
              },
            },
          },
        },
      },
      orderBy: { startsAtUtc: 'asc' },
      take: 100,
    });

    return {
      jitsiConfigured: providerStatus.configured,
      items: sessions.map((s) => {
        const uniqueJoined = new Set(
          (s.liveRoom?.participantSessions ?? []).map((p) => p.userId),
        ).size;
        return {
          sessionId: s.id,
          title: s.title ?? s.template?.title ?? 'Yoga Class',
          category: s.category ?? s.template?.category ?? null,
          level: s.level ?? s.template?.level ?? 'OPEN',
          instructor: s.instructor,
          startsAtUtc: s.startsAtUtc.toISOString(),
          endsAtUtc: s.endsAtUtc.toISOString(),
          sessionStatus: s.status,
          bookedCount: s._count.bookings,
          capacity: s.capacity,
          liveRoomId: s.liveRoom?.id ?? null,
          liveRoomStatus: s.liveRoom?.status ?? LiveRoomStatus.SCHEDULED,
          recordingEnabled: s.liveRoom?.recordingEnabled ?? false,
          uniqueJoinedCount: uniqueJoined,
          recordingsCount: s.recordings.length,
        };
      }),
    };
  }

  async endLiveSession(
    sessionId: string,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.classSession.findUnique({
        where: { id: sessionId },
        include: { liveRoom: true },
      });
      if (!session) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Class session not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (actor.role === UserRole.INSTRUCTOR && session.instructorId !== actor.id) {
        throw new DomainException(
          DomainErrorCode.FORBIDDEN,
          'Instructors may only end their own assigned sessions.',
          HttpStatus.FORBIDDEN,
        );
      }
      const room = session.liveRoom ?? (await this.ensureLiveRoom(sessionId, tx));

      const openParticipants = await tx.liveParticipantSession.findMany({
        where: { liveRoomId: room.id, leftAtUtc: null },
      });
      for (const ps of openParticipants) {
        const durationSeconds = Math.max(
          0,
          Math.floor((now.getTime() - ps.joinedAtUtc.getTime()) / 1000),
        );
        await tx.liveParticipantSession.update({
          where: { id: ps.id },
          data: { leftAtUtc: now, durationSeconds },
        });
      }

      const updatedRoom = await tx.liveRoom.update({
        where: { id: room.id },
        data: {
          status: LiveRoomStatus.ENDED,
          endedAtUtc: now,
        },
      });

      await tx.liveRoomEvent.create({
        data: {
          liveRoomId: room.id,
          userId: actor.id,
          eventType: LiveRoomEventType.ROOM_ENDED,
          source: LiveEventSource.INSTRUCTOR_ACTION,
          metadataJson: { closedParticipantIntervals: openParticipants.length },
          occurredAtUtc: now,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'LIVE_CLASS_ENDED',
          entityType: 'LIVE_ROOM',
          entityId: room.id,
          metadata: {
            sessionId,
            closedParticipantIntervals: openParticipants.length,
          },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updatedRoom;
    });
  }

  async updateRoomSettings(
    sessionId: string,
    dto: UpdateLiveRoomSettingsDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      select: { id: true, mode: true, instructorId: true },
    });
    if (!session) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (session.mode !== ClassMode.ONLINE) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_NOT_ONLINE,
        'Only online sessions have live room settings.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (actor.role === UserRole.INSTRUCTOR && session.instructorId !== actor.id) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Instructors may only configure their own assigned sessions.',
        HttpStatus.FORBIDDEN,
      );
    }

    const room = await this.ensureLiveRoom(sessionId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveRoom.update({
        where: { id: room.id },
        data: {
          ...(dto.recordingEnabled !== undefined
            ? { recordingEnabled: dto.recordingEnabled }
            : {}),
          ...(dto.recordingConsentNotice !== undefined
            ? { recordingConsentNotice: dto.recordingConsentNotice }
            : {}),
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'LIVE_ROOM_SETTINGS_UPDATED',
          entityType: 'LIVE_ROOM',
          entityId: room.id,
          metadata: { changes: dto as unknown as Prisma.InputJsonValue },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  async getRoomStatus(sessionId: string, viewer: AuthenticatedUser) {
    const config = await this.academyConfig.getConfig();
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: {
        liveRoom: {
          include: {
            participantSessions: {
              where: { leftAtUtc: null },
              select: { userId: true },
            },
          },
        },
      },
    });
    if (!session || (session.status === ClassSessionStatus.DRAFT && viewer.role === UserRole.CUSTOMER)) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (session.mode !== ClassMode.ONLINE) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_NOT_ONLINE,
        'Session is not an online class.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const activeUserIds = new Set(
      (session.liveRoom?.participantSessions ?? []).map((p) => p.userId),
    );
    const joinWindow = this.computeJoinWindow(
      session.startsAtUtc,
      session.endsAtUtc,
      config.jitsiJoinOpenMinutesBefore,
      config.jitsiJoinCloseMinutesAfter,
      new Date(),
    );

    return {
      sessionId: session.id,
      liveRoomId: session.liveRoom?.id ?? null,
      status: session.liveRoom?.status ?? LiveRoomStatus.SCHEDULED,
      activeParticipantCount: activeUserIds.size,
      recordingEnabled: session.liveRoom?.recordingEnabled ?? false,
      openedAtUtc: session.liveRoom?.openedAtUtc?.toISOString() ?? null,
      endedAtUtc: session.liveRoom?.endedAtUtc?.toISOString() ?? null,
      joinWindow,
    };
  }

  /**
   * Idempotent client-reported join/leave/rejoin event tracking.
   * NOTE: Client events are stored with `source = CLIENT_REPORTED`.
   * Server-verified Jitsi webhooks (`source = JITSI_WEBHOOK`) are authoritative
   * when enabled in the Jitsi deployment.
   */
  async recordParticipantEvent(
    sessionId: string,
    dto: ReportParticipantEventDto,
    actor: AuthenticatedUser,
  ) {
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: { liveRoom: true },
    });
    if (!session) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (session.mode !== ClassMode.ONLINE) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_NOT_ONLINE,
        'Only online sessions accept participant events.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const isHost =
      actor.role === UserRole.ADMIN ||
      (actor.role === UserRole.INSTRUCTOR && session.instructorId === actor.id);

    let bookingId: string | null = null;
    if (!isHost) {
      const booking = await this.prisma.booking.findFirst({
        where: {
          userId: actor.id,
          sessionId: session.id,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
        },
        select: { id: true },
      });
      if (!booking) {
        throw new DomainException(
          DomainErrorCode.FORBIDDEN,
          'You are not authorized to report events for this session.',
          HttpStatus.FORBIDDEN,
        );
      }
      bookingId = booking.id;
    }

    const occurredAt = dto.occurredAtUtc ? new Date(dto.occurredAtUtc) : new Date();
    // Clamp absurd future timestamps slightly ahead of server clock
    const safeOccurredAt =
      occurredAt.getTime() > Date.now() + 5 * 60_000 ? new Date() : occurredAt;

    return this.applyParticipantEvent({
      sessionId,
      userId: actor.id,
      role: actor.role,
      bookingId,
      eventType: dto.eventType,
      source: LiveEventSource.CLIENT_REPORTED,
      clientEventId: dto.clientEventId,
      occurredAtUtc: safeOccurredAt,
    });
  }

  private async applyParticipantEvent(params: {
    sessionId: string;
    userId: string;
    role: UserRole;
    bookingId: string | null;
    eventType: 'JOINED' | 'LEFT' | 'REJOINED';
    source: LiveEventSource;
    clientEventId?: string;
    externalEventId?: string;
    occurredAtUtc: Date;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const room = await this.ensureLiveRoom(params.sessionId, tx);

      // Idempotency check on clientEventId or externalEventId
      if (params.externalEventId) {
        const dup = await tx.liveRoomEvent.findUnique({
          where: { externalEventId: params.externalEventId },
        });
        if (dup) {
          return { deduplicated: true, liveRoomId: room.id };
        }
      }
      if (params.clientEventId) {
        const dupSession = await tx.liveParticipantSession.findFirst({
          where: { liveRoomId: room.id, clientEventId: params.clientEventId },
        });
        if (dupSession) {
          return { deduplicated: true, liveRoomId: room.id };
        }
      }

      if (params.eventType === 'JOINED' || params.eventType === 'REJOINED') {
        const previousJoins = await tx.liveParticipantSession.count({
          where: { liveRoomId: room.id, userId: params.userId },
        });
        const eventTypeEnum =
          previousJoins > 0
            ? LiveRoomEventType.PARTICIPANT_REJOINED
            : LiveRoomEventType.PARTICIPANT_JOINED;

        // Out-of-order check: if a LEFT event (or room end) already arrived with an
        // equal or later timestamp, close the interval immediately with accurate duration.
        let inferredLeftAt: Date | null = null;
        if (params.source === LiveEventSource.JITSI_WEBHOOK) {
          const subsequentLeft = await tx.liveRoomEvent.findFirst({
            where: {
              liveRoomId: room.id,
              userId: params.userId,
              eventType: LiveRoomEventType.PARTICIPANT_LEFT,
              source: LiveEventSource.JITSI_WEBHOOK,
              occurredAtUtc: { gte: params.occurredAtUtc },
            },
            orderBy: { occurredAtUtc: 'asc' },
            select: { occurredAtUtc: true },
          });
          if (subsequentLeft) {
            inferredLeftAt = subsequentLeft.occurredAtUtc;
          } else if (room.endedAtUtc && room.endedAtUtc >= params.occurredAtUtc) {
            inferredLeftAt = room.endedAtUtc;
          }
        }
        const inferredDuration =
          inferredLeftAt !== null
            ? Math.max(
                0,
                Math.floor((inferredLeftAt.getTime() - params.occurredAtUtc.getTime()) / 1000),
              )
            : null;

        await tx.liveParticipantSession.create({
          data: {
            liveRoomId: room.id,
            userId: params.userId,
            bookingId: params.bookingId,
            role: params.role,
            clientEventId: params.clientEventId ?? null,
            source: params.source,
            joinedAtUtc: params.occurredAtUtc,
            ...(inferredLeftAt !== null
              ? { leftAtUtc: inferredLeftAt, durationSeconds: inferredDuration }
              : {}),
          },
        });

        await tx.liveRoomEvent.create({
          data: {
            liveRoomId: room.id,
            userId: params.userId,
            eventType: eventTypeEnum,
            source: params.source,
            externalEventId: params.externalEventId ?? null,
            metadataJson: {
              role: params.role,
              rejoin: previousJoins > 0,
              ...(inferredLeftAt !== null ? { outOfOrderClosedAtUtc: inferredLeftAt.toISOString() } : {}),
            },
            occurredAtUtc: params.occurredAtUtc,
          },
        });

        // Never regress ENDED/CLOSED/CANCELLED rooms back to OPEN on delayed joins.
        if (room.status === LiveRoomStatus.SCHEDULED) {
          await tx.liveRoom.update({
            where: { id: room.id },
            data: {
              status: LiveRoomStatus.OPEN,
              openedAtUtc: room.openedAtUtc ?? params.occurredAtUtc,
            },
          });
        }

        // Update Attendance ONLY for server-verified webhooks or existing booking without manual override.
        // Never overwrite INSTRUCTOR_MANUAL or ADMIN_OVERRIDE decisions.
        if (params.bookingId) {
          const existingAttendance = await tx.attendance.findUnique({
            where: { bookingId: params.bookingId },
          });
          const canAutoUpdate =
            !existingAttendance ||
            existingAttendance.source === AttendanceSource.LIVE_JOIN_EVENT;

          if (canAutoUpdate && params.source === LiveEventSource.JITSI_WEBHOOK) {
            await tx.attendance.upsert({
              where: { bookingId: params.bookingId },
              update: {
                status: AttendanceStatus.PRESENT,
                source: AttendanceSource.LIVE_JOIN_EVENT,
                markedAtUtc: params.occurredAtUtc,
              },
              create: {
                bookingId: params.bookingId,
                status: AttendanceStatus.PRESENT,
                source: AttendanceSource.LIVE_JOIN_EVENT,
                notes: 'Verified via Jitsi server webhook join event.',
                markedAtUtc: params.occurredAtUtc,
              },
            });
            await tx.booking.update({
              where: { id: params.bookingId },
              data: { status: BookingStatus.ATTENDED },
            });
          }
        }
      } else {
        // LEFT: close most recent open interval for this user
        const openInterval = await tx.liveParticipantSession.findFirst({
          where: {
            liveRoomId: room.id,
            userId: params.userId,
            leftAtUtc: null,
          },
          orderBy: { joinedAtUtc: 'desc' },
        });
        let durationSeconds: number | null = null;
        if (openInterval) {
          const clampedLeft =
            params.occurredAtUtc < openInterval.joinedAtUtc
              ? openInterval.joinedAtUtc
              : params.occurredAtUtc;
          durationSeconds = Math.max(
            0,
            Math.floor((clampedLeft.getTime() - openInterval.joinedAtUtc.getTime()) / 1000),
          );
          await tx.liveParticipantSession.update({
            where: { id: openInterval.id },
            data: {
              leftAtUtc: clampedLeft,
              durationSeconds,
            },
          });
        }

        await tx.liveRoomEvent.create({
          data: {
            liveRoomId: room.id,
            userId: params.userId,
            eventType: LiveRoomEventType.PARTICIPANT_LEFT,
            source: params.source,
            externalEventId: params.externalEventId ?? null,
            metadataJson: { role: params.role, durationSeconds },
            occurredAtUtc: params.occurredAtUtc,
          },
        });
      }

      return { deduplicated: false, liveRoomId: room.id };
    });
  }

  /**
   * Returns deduplicated participant & attendance summary for assigned INSTRUCTOR or ADMIN.
   * Minimal PII only (id, fullName, role — never email/phone/payment info).
   */
  async getRoomParticipantsAndAttendance(sessionId: string, actor: AuthenticatedUser) {
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: {
        liveRoom: {
          include: {
            participantSessions: {
              include: {
                user: { select: { id: true, fullName: true, role: true } },
              },
              orderBy: { joinedAtUtc: 'asc' },
            },
          },
        },
        bookings: {
          where: {
            status: {
              in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED, BookingStatus.NO_SHOW],
            },
          },
          include: {
            user: { select: { id: true, fullName: true, role: true } },
            attendance: {
              select: { status: true, source: true, markedAtUtc: true, notes: true },
            },
          },
        },
      },
    });

    if (!session) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (actor.role === UserRole.INSTRUCTOR && session.instructorId !== actor.id) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Instructors may only view participants for their own assigned sessions.',
        HttpStatus.FORBIDDEN,
      );
    }

    // Deduplicate join/rejoin intervals by userId so duplicate joins never inflate headcount.
    const byUser = new Map<
      string,
      {
        userId: string;
        fullName: string;
        role: UserRole;
        joinCount: number;
        totalDurationSeconds: number;
        firstJoinedAtUtc: string;
        lastLeftAtUtc: string | null;
        isCurrentlyActive: boolean;
        sources: Set<LiveEventSource>;
        bookingId: string | null;
        bookingStatus: BookingStatus | null;
        attendanceStatus: AttendanceStatus | null;
        attendanceSource: AttendanceSource | null;
      }
    >();

    for (const ps of session.liveRoom?.participantSessions ?? []) {
      const existing = byUser.get(ps.userId);
      const dur = ps.durationSeconds ?? 0;
      if (!existing) {
        byUser.set(ps.userId, {
          userId: ps.userId,
          fullName: ps.user.fullName,
          role: ps.role,
          joinCount: 1,
          totalDurationSeconds: dur,
          firstJoinedAtUtc: ps.joinedAtUtc.toISOString(),
          lastLeftAtUtc: ps.leftAtUtc?.toISOString() ?? null,
          isCurrentlyActive: ps.leftAtUtc === null,
          sources: new Set([ps.source]),
          bookingId: ps.bookingId,
          bookingStatus: null,
          attendanceStatus: null,
          attendanceSource: null,
        });
      } else {
        existing.joinCount += 1;
        existing.totalDurationSeconds += dur;
        if (ps.leftAtUtc === null) {
          existing.isCurrentlyActive = true;
        } else if (
          !existing.lastLeftAtUtc ||
          ps.leftAtUtc.toISOString() > existing.lastLeftAtUtc
        ) {
          existing.lastLeftAtUtc = ps.leftAtUtc.toISOString();
        }
        existing.sources.add(ps.source);
      }
    }

    const bookingsByUser = new Map(session.bookings.map((b) => [b.userId, b]));
    for (const b of session.bookings) {
      const row = byUser.get(b.userId);
      if (row) {
        row.bookingId = b.id;
        row.bookingStatus = b.status;
        row.attendanceStatus = b.attendance?.status ?? null;
        row.attendanceSource = b.attendance?.source ?? null;
      }
    }

    const participants = Array.from(byUser.values()).map((p) => ({
      userId: p.userId,
      fullName: p.fullName,
      role: p.role,
      joinCount: p.joinCount,
      totalDurationSeconds: p.totalDurationSeconds,
      firstJoinedAtUtc: p.firstJoinedAtUtc,
      lastLeftAtUtc: p.lastLeftAtUtc,
      isCurrentlyActive: p.isCurrentlyActive,
      eventSources: Array.from(p.sources),
      bookingId: p.bookingId ?? bookingsByUser.get(p.userId)?.id ?? null,
      bookingStatus: p.bookingStatus ?? bookingsByUser.get(p.userId)?.status ?? null,
      attendanceStatus: p.attendanceStatus,
      attendanceSource: p.attendanceSource,
    }));

    const roster = session.bookings.map((b) => ({
      bookingId: b.id,
      userId: b.userId,
      fullName: b.user.fullName,
      bookingStatus: b.status,
      joinedLiveRoom: byUser.has(b.userId),
      totalDurationSeconds: byUser.get(b.userId)?.totalDurationSeconds ?? 0,
      attendanceStatus: b.attendance?.status ?? null,
      attendanceSource: b.attendance?.source ?? null,
    }));

    return {
      sessionId: session.id,
      liveRoomId: session.liveRoom?.id ?? null,
      liveRoomStatus: session.liveRoom?.status ?? LiveRoomStatus.SCHEDULED,
      uniqueParticipantCount: participants.length,
      bookedCount: session.bookings.length,
      presentCount: roster.filter((r) => r.attendanceStatus === AttendanceStatus.PRESENT).length,
      attendanceVerificationNote:
        'Client-reported join/leave events are advisory. Enable Jitsi server webhooks (JITSI_WEBHOOK_SECRET) for authoritative automatic attendance marking.',
      participants,
      roster,
    };
  }

  /**
   * Authoritative 8x8 JaaS webhook ingestion:
   * 1. Verifies Authorization header and/or X-Jaas-Signature BEFORE processing.
   * 2. Persists sanitized payload durably in `jaas_webhook_events`.
   * 3. Deduplicates using JaaS `idempotencyKey` (retriable if previous attempt FAILED).
   * 4. Handles out-of-order ROOM_CREATED, PARTICIPANT_JOINED, PARTICIPANT_LEFT,
   *    ROOM_DESTROYED, and RECORDING_UPLOADED events safely.
   * 5. Never marks attendance from unsigned/unverified events or stores temporary URLs.
   */
  async handleWebhook(
    rawBody: Buffer | undefined,
    headers: JaasWebhookHeaders,
    dto: JitsiWebhookEventDto,
  ) {
    // 1. Verify webhook authenticity strictly BEFORE any database mutation.
    const authResult = this.jitsi.verifyJaasWebhookAuth({
      rawBody,
      authorizationHeader: headers.authorizationHeader,
      jaasSignatureHeader: headers.jaasSignatureHeader,
    });

    const providerEventId = dto.idempotencyKey.trim();
    const eventType = dto.eventType.trim().toUpperCase();
    const occurredAt =
      typeof dto.timestamp === 'number' && Number.isFinite(dto.timestamp)
        ? new Date(dto.timestamp > 1e12 ? dto.timestamp : dto.timestamp * 1000)
        : new Date();
    const fqn = dto.fqn?.trim() || null;
    const roomSlug = fqn
      ? fqn.includes('/')
        ? fqn.split('/').slice(-1)[0].trim()
        : fqn
      : null;

    // 2. Durable persistence + idempotency check in `jaas_webhook_events`.
    const sanitizedPayload = sanitizeJaasPayloadForStorage(dto);
    const existingWebhook = await this.prisma.jaasWebhookEvent.findUnique({
      where: { providerEventId },
    });

    if (existingWebhook) {
      if (
        existingWebhook.processingStatus === 'PROCESSED' ||
        existingWebhook.processingStatus === 'IGNORED'
      ) {
        return {
          processed: false,
          deduplicated: true,
          eventType,
          providerEventId,
        };
      }
      // Retry path for previously FAILED webhooks (e.g., transient storage outage).
      await this.prisma.jaasWebhookEvent.update({
        where: { id: existingWebhook.id },
        data: {
          attempts: { increment: 1 },
          errorMessage: null,
          processingStatus: 'RECEIVED',
        },
      });
    } else {
      try {
        await this.prisma.jaasWebhookEvent.create({
          data: {
            provider: 'JAAS',
            providerEventId,
            eventType,
            fqn,
            roomSlug,
            jaasSessionId: dto.sessionId ?? null,
            authVerified: true,
            authMethod: authResult.authMethod,
            payloadJson: sanitizedPayload,
            processingStatus: 'RECEIVED',
            eventTimestampUtc: occurredAt,
          },
        });
      } catch (err) {
        // Concurrent duplicate insert on unique providerEventId.
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          return {
            processed: false,
            deduplicated: true,
            eventType,
            providerEventId,
          };
        }
        throw err;
      }
    }

    const markWebhook = async (
      status: 'PROCESSED' | 'IGNORED' | 'FAILED',
      opts?: { liveRoomId?: string | null; errorMessage?: string | null },
    ) => {
      await this.prisma.jaasWebhookEvent.update({
        where: { providerEventId },
        data: {
          processingStatus: status,
          processedAtUtc: new Date(),
          ...(opts?.liveRoomId !== undefined ? { liveRoomId: opts.liveRoomId } : {}),
          ...(opts?.errorMessage !== undefined ? { errorMessage: opts.errorMessage } : {}),
        },
      });
    };

    const supportedEvents = new Set([
      'ROOM_CREATED',
      'PARTICIPANT_JOINED',
      'PARTICIPANT_LEFT',
      'ROOM_DESTROYED',
      'RECORDING_UPLOADED',
    ]);
    if (!supportedEvents.has(eventType)) {
      await markWebhook('IGNORED', { errorMessage: `UNSUPPORTED_EVENT_TYPE:${eventType}` });
      return {
        processed: false,
        ignored: true,
        reason: 'UNSUPPORTED_EVENT_TYPE',
        eventType,
      };
    }

    if (!roomSlug) {
      await markWebhook('IGNORED', { errorMessage: 'MISSING_ROOM_FQN' });
      return { processed: false, ignored: true, reason: 'MISSING_ROOM_FQN', eventType };
    }

    const room = await this.prisma.liveRoom.findUnique({
      where: { roomSlug },
      include: {
        session: {
          select: {
            id: true,
            title: true,
            instructorId: true,
            template: { select: { title: true } },
          },
        },
      },
    });
    if (!room) {
      await markWebhook('IGNORED', { errorMessage: 'ROOM_NOT_FOUND' });
      return { processed: false, ignored: true, reason: 'ROOM_NOT_FOUND', eventType };
    }

    const data = dto.data ?? {};

    try {
      if (eventType === 'ROOM_CREATED') {
        await this.prisma.$transaction(async (tx) => {
          const dupEvent = await tx.liveRoomEvent.findUnique({
            where: { externalEventId: providerEventId },
          });
          if (!dupEvent) {
            await tx.liveRoomEvent.create({
              data: {
                liveRoomId: room.id,
                eventType: LiveRoomEventType.ROOM_CREATED,
                source: LiveEventSource.JITSI_WEBHOOK,
                externalEventId: providerEventId,
                metadataJson: {
                  jaasSessionId: dto.sessionId ?? null,
                  isBreakout: Boolean(data.isBreakout),
                },
                occurredAtUtc: occurredAt,
              },
            });
          }

          // Out-of-order safety: never regress ENDED/CLOSED/CANCELLED back to OPEN.
          const shouldOpen = room.status === LiveRoomStatus.SCHEDULED;
          const earlierOpenedAt =
            !room.openedAtUtc || occurredAt < room.openedAtUtc
              ? occurredAt
              : room.openedAtUtc;
          await tx.liveRoom.update({
            where: { id: room.id },
            data: {
              ...(shouldOpen ? { status: LiveRoomStatus.OPEN } : {}),
              openedAtUtc: earlierOpenedAt,
            },
          });
        });

        await markWebhook('PROCESSED', { liveRoomId: room.id });
        return { processed: true, eventType, liveRoomId: room.id };
      }

      if (eventType === 'ROOM_DESTROYED') {
        await this.prisma.$transaction(async (tx) => {
          const dupEvent = await tx.liveRoomEvent.findUnique({
            where: { externalEventId: providerEventId },
          });
          if (dupEvent) return;

          const openParticipants = await tx.liveParticipantSession.findMany({
            where: { liveRoomId: room.id, leftAtUtc: null },
          });
          for (const ps of openParticipants) {
            const clampedEnd = occurredAt < ps.joinedAtUtc ? ps.joinedAtUtc : occurredAt;
            const durationSeconds = Math.max(
              0,
              Math.floor((clampedEnd.getTime() - ps.joinedAtUtc.getTime()) / 1000),
            );
            await tx.liveParticipantSession.update({
              where: { id: ps.id },
              data: { leftAtUtc: clampedEnd, durationSeconds },
            });
          }

          const nextEndedAt =
            !room.endedAtUtc || occurredAt > room.endedAtUtc ? occurredAt : room.endedAtUtc;
          await tx.liveRoom.update({
            where: { id: room.id },
            data: {
              ...(room.status !== LiveRoomStatus.CANCELLED
                ? { status: LiveRoomStatus.ENDED }
                : {}),
              endedAtUtc: nextEndedAt,
            },
          });

          await tx.liveRoomEvent.create({
            data: {
              liveRoomId: room.id,
              eventType: LiveRoomEventType.ROOM_DESTROYED,
              source: LiveEventSource.JITSI_WEBHOOK,
              externalEventId: providerEventId,
              metadataJson: {
                jaasSessionId: dto.sessionId ?? null,
                closedParticipantIntervals: openParticipants.length,
              },
              occurredAtUtc: occurredAt,
            },
          });
        });

        await markWebhook('PROCESSED', { liveRoomId: room.id });
        return { processed: true, eventType, liveRoomId: room.id };
      }

      if (eventType === 'RECORDING_UPLOADED') {
        const rawLink =
          typeof data.preAuthenticatedLink === 'string'
            ? data.preAuthenticatedLink.trim()
            : '';
        if (!rawLink) {
          await markWebhook('FAILED', {
            liveRoomId: room.id,
            errorMessage: 'MISSING_PRE_AUTHENTICATED_LINK',
          });
          throw new DomainException(
            DomainErrorCode.VALIDATION_ERROR,
            'RECORDING_UPLOADED webhook is missing data.preAuthenticatedLink.',
            HttpStatus.UNPROCESSABLE_ENTITY,
          );
        }

        const durationSeconds =
          typeof data.duration === 'number' && Number.isFinite(data.duration) && data.duration >= 0
            ? Math.round(data.duration)
            : typeof data.durationSeconds === 'number' &&
                Number.isFinite(data.durationSeconds) &&
                data.durationSeconds >= 0
              ? Math.round(data.durationSeconds)
              : null;
        const externalRecordingId =
          typeof data.recordingId === 'string' && data.recordingId.trim().length > 0
            ? data.recordingId.trim().slice(0, 128)
            : providerEventId;

        const ingestion = await this.recordings.ingestFromJaasWebhook({
          externalRecordingId,
          sessionId: room.sessionId,
          liveRoomId: room.id,
          ownerUserId: room.hostUserId ?? room.session.instructorId,
          sessionTitle: room.session.title ?? room.session.template?.title ?? 'Yoga Class',
          preAuthenticatedLink: rawLink,
          recordedAtUtc: occurredAt,
          durationSeconds,
          requestId: providerEventId,
        });

        const dupEvent = await this.prisma.liveRoomEvent.findUnique({
          where: { externalEventId: providerEventId },
        });
        if (!dupEvent) {
          await this.prisma.liveRoomEvent.create({
            data: {
              liveRoomId: room.id,
              eventType: LiveRoomEventType.RECORDING_UPLOADED,
              source: LiveEventSource.JITSI_WEBHOOK,
              externalEventId: providerEventId,
              metadataJson: {
                recordingId: ingestion.recordingId,
                storageObjectId: ingestion.storageObjectId,
                status: ingestion.status,
                sizeBytes: ingestion.sizeBytes ?? null,
                notificationsQueued: ingestion.notificationsQueued ?? 0,
              },
              occurredAtUtc: occurredAt,
            },
          });
        }

        await markWebhook('PROCESSED', { liveRoomId: room.id });
        return {
          processed: true,
          eventType,
          liveRoomId: room.id,
          recordingId: ingestion.recordingId,
          recordingStatus: ingestion.status,
          deduplicated: ingestion.deduplicated,
        };
      }

      // PARTICIPANT_JOINED / PARTICIPANT_LEFT
      const rawUserId = typeof data.id === 'string' ? data.id.trim() : '';
      const rawEmail = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';

      let user: { id: string; role: UserRole } | null = null;
      if (UUID_REGEX.test(rawUserId)) {
        user = await this.prisma.user.findUnique({
          where: { id: rawUserId },
          select: { id: true, role: true },
        });
      }
      if (!user && rawEmail) {
        user = await this.prisma.user.findUnique({
          where: { email: rawEmail },
          select: { id: true, role: true },
        });
      }

      if (!user) {
        await markWebhook('IGNORED', {
          liveRoomId: room.id,
          errorMessage: 'USER_NOT_FOUND',
        });
        return { processed: false, ignored: true, reason: 'USER_NOT_FOUND', eventType };
      }

      const booking = await this.prisma.booking.findFirst({
        where: {
          userId: user.id,
          sessionId: room.sessionId,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
        },
        select: { id: true },
      });

      const result = await this.applyParticipantEvent({
        sessionId: room.sessionId,
        userId: user.id,
        role: user.role,
        bookingId: booking?.id ?? null,
        eventType: eventType === 'PARTICIPANT_JOINED' ? 'JOINED' : 'LEFT',
        source: LiveEventSource.JITSI_WEBHOOK,
        externalEventId: providerEventId,
        occurredAtUtc: occurredAt,
      });

      await markWebhook('PROCESSED', { liveRoomId: room.id });
      return { processed: true, eventType, ...result };
    } catch (err) {
      if (err instanceof RecordingIngestionError) {
        await markWebhook('FAILED', {
          liveRoomId: room.id,
          errorMessage: err.message.slice(0, 1000),
        });
        throw new DomainException(err.code, err.message, err.httpStatus);
      }
      if (err instanceof DomainException) {
        throw err;
      }
      const message =
        err instanceof Error ? err.message.slice(0, 1000) : 'Webhook processing failed.';
      await markWebhook('FAILED', { liveRoomId: room.id, errorMessage: message });
      throw err;
    }
  }
}
