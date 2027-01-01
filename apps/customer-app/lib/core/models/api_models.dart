import 'package:intl/intl.dart';

/// Strongly typed DTOs matching the NestJS `/api/v1` Swagger contract.

class ApiUserProfile {
  const ApiUserProfile({
    required this.id,
    this.email,
    required this.emailVerified,
    this.phone,
    required this.fullName,
    required this.role,
    required this.status,
    this.preferredDisplayTimezone,
  });

  final String id;
  final String? email;
  final bool emailVerified;
  final String? phone;
  final String fullName;
  final String role;
  final String status;
  final String? preferredDisplayTimezone;

  String get initial {
    final trimmed = fullName.trim();
    return trimmed.isEmpty ? 'G' : trimmed[0].toUpperCase();
  }

  factory ApiUserProfile.fromJson(Map<String, dynamic> json) {
    return ApiUserProfile(
      id: json['id'] as String,
      email: json['email'] as String?,
      emailVerified: (json['emailVerified'] as bool?) ?? false,
      phone: json['phone'] as String?,
      fullName: (json['fullName'] as String?) ?? 'GVYA Member',
      role: (json['role'] as String?) ?? 'CUSTOMER',
      status: (json['status'] as String?) ?? 'ACTIVE',
      preferredDisplayTimezone: json['preferredDisplayTimezone'] as String?,
    );
  }
}

class ApiAcademyConfig {
  const ApiAcademyConfig({
    required this.academyName,
    required this.timezone,
    required this.weekStartDay,
    required this.maxBookingsPerWeek,
    this.bookingOpenDaysAhead,
    this.bookingCloseMinutesBefore,
    this.cancelFreeCutoffMinutes,
    this.jitsiJoinOpenMinutesBefore,
    this.jitsiJoinCloseMinutesAfter,
  });

  final String academyName;
  final String timezone;
  final String weekStartDay;
  final int maxBookingsPerWeek;
  final int? bookingOpenDaysAhead;
  final int? bookingCloseMinutesBefore;
  final int? cancelFreeCutoffMinutes;
  final int? jitsiJoinOpenMinutesBefore;
  final int? jitsiJoinCloseMinutesAfter;

  factory ApiAcademyConfig.fromJson(Map<String, dynamic> json) {
    return ApiAcademyConfig(
      academyName:
          (json['academyName'] as String?) ?? 'Guinness Vijay Yoga Academy',
      timezone: (json['timezone'] as String?) ?? 'Asia/Kolkata',
      weekStartDay: (json['weekStartDay'] as String?) ?? 'MONDAY',
      maxBookingsPerWeek: (json['maxBookingsPerWeek'] as int?) ?? 3,
      bookingOpenDaysAhead: json['bookingOpenDaysAhead'] as int?,
      bookingCloseMinutesBefore: json['bookingCloseMinutesBefore'] as int?,
      cancelFreeCutoffMinutes: json['cancelFreeCutoffMinutes'] as int?,
      jitsiJoinOpenMinutesBefore: json['jitsiJoinOpenMinutesBefore'] as int?,
      jitsiJoinCloseMinutesAfter: json['jitsiJoinCloseMinutesAfter'] as int?,
    );
  }
}

class ApiMembershipPlan {
  const ApiMembershipPlan({
    required this.id,
    required this.code,
    required this.name,
    this.description,
    required this.durationDays,
    this.totalCredits,
    required this.priceMinor,
    required this.currency,
    required this.isActive,
  });

  final String id;
  final String code;
  final String name;
  final String? description;
  final int durationDays;
  final int? totalCredits;
  final int priceMinor;
  final String currency;
  final bool isActive;

  String get formattedPrice {
    final major = priceMinor / 100.0;
    final symbol = currency == 'INR' ? '₹' : '$currency ';
    return major == major.roundToDouble()
        ? '$symbol${major.toInt()}'
        : '$symbol${major.toStringAsFixed(2)}';
  }

  String get creditsLabel =>
      totalCredits == null ? 'Unlimited (3/week cap)' : '$totalCredits credits';

  factory ApiMembershipPlan.fromJson(Map<String, dynamic> json) {
    return ApiMembershipPlan(
      id: json['id'] as String,
      code: (json['code'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      description: json['description'] as String?,
      durationDays: (json['durationDays'] as int?) ?? 30,
      totalCredits: json['totalCredits'] as int?,
      priceMinor: (json['priceMinor'] as int?) ?? 0,
      currency: (json['currency'] as String?) ?? 'INR',
      isActive: (json['isActive'] as bool?) ?? true,
    );
  }
}

class ApiUserMembership {
  const ApiUserMembership({
    required this.id,
    required this.userId,
    required this.planId,
    required this.status,
    required this.validFromUtc,
    required this.validToUtc,
    required this.plan,
    this.creditBalance,
  });

  final String id;
  final String userId;
  final String planId;
  final String status;
  final DateTime validFromUtc;
  final DateTime validToUtc;
  final ApiMembershipPlan plan;
  final int? creditBalance;

  bool get isActive => status == 'ACTIVE';

  String get validityRangeLabel {
    final fmt = DateFormat('dd MMM yyyy');
    return '${fmt.format(validFromUtc.toLocal())} – ${fmt.format(validToUtc.toLocal())}';
  }

  factory ApiUserMembership.fromJson(Map<String, dynamic> json) {
    return ApiUserMembership(
      id: json['id'] as String,
      userId: json['userId'] as String,
      planId: json['planId'] as String,
      status: (json['status'] as String?) ?? 'PENDING_PAYMENT',
      validFromUtc: DateTime.parse(json['validFromUtc'] as String).toUtc(),
      validToUtc: DateTime.parse(json['validToUtc'] as String).toUtc(),
      plan: ApiMembershipPlan.fromJson(json['plan'] as Map<String, dynamic>),
      creditBalance: json['creditBalance'] as int?,
    );
  }
}

class ApiCreditLedgerEntry {
  const ApiCreditLedgerEntry({
    required this.id,
    required this.delta,
    required this.reason,
    this.note,
    this.bookingId,
    required this.createdAtUtc,
  });

  final String id;
  final int delta;
  final String reason;
  final String? note;
  final String? bookingId;
  final DateTime createdAtUtc;

  factory ApiCreditLedgerEntry.fromJson(Map<String, dynamic> json) {
    return ApiCreditLedgerEntry(
      id: json['id'] as String,
      delta: (json['delta'] as int?) ?? 0,
      reason: (json['reason'] as String?) ?? '',
      note: json['note'] as String?,
      bookingId: json['bookingId'] as String?,
      createdAtUtc: DateTime.parse(json['createdAtUtc'] as String).toUtc(),
    );
  }
}

class ApiInstructorSummary {
  const ApiInstructorSummary({required this.id, required this.fullName});
  final String id;
  final String fullName;

  factory ApiInstructorSummary.fromJson(Map<String, dynamic> json) {
    return ApiInstructorSummary(
      id: json['id'] as String,
      fullName: (json['fullName'] as String?) ?? 'GVYA Instructor',
    );
  }
}

class ApiClassSession {
  const ApiClassSession({
    required this.id,
    required this.title,
    this.description,
    this.category,
    required this.level,
    required this.mode,
    this.locationLabel,
    required this.instructor,
    required this.startsAtUtc,
    required this.endsAtUtc,
    required this.capacity,
    required this.bookedCount,
    required this.remainingCapacity,
    required this.status,
    this.viewerBookingId,
    this.viewerBookingStatus,
  });

  final String id;
  final String title;
  final String? description;
  final String? category;
  final String level;
  final String mode; // ONLINE | OFFLINE
  final String? locationLabel;
  final ApiInstructorSummary instructor;
  final DateTime startsAtUtc;
  final DateTime endsAtUtc;
  final int capacity;
  final int bookedCount;
  final int remainingCapacity;
  final String status;
  final String? viewerBookingId;
  final String? viewerBookingStatus;

  bool get isOnline => mode == 'ONLINE';
  bool get isFull => remainingCapacity <= 0;
  bool get isBookedByViewer => viewerBookingId != null;
  int get durationMinutes => endsAtUtc.difference(startsAtUtc).inMinutes;

  String get localTimeLabel =>
      DateFormat('hh:mm a').format(startsAtUtc.toLocal());
  String get localDateLabel =>
      DateFormat('EEE, dd MMM').format(startsAtUtc.toLocal());

  factory ApiClassSession.fromJson(Map<String, dynamic> json) {
    final viewerBooking = json['viewerBooking'] as Map<String, dynamic>?;
    return ApiClassSession(
      id: json['id'] as String,
      title: (json['title'] as String?) ?? 'Yoga Session',
      description: json['description'] as String?,
      category: json['category'] as String?,
      level: (json['level'] as String?) ?? 'OPEN',
      mode: (json['mode'] as String?) ?? 'ONLINE',
      locationLabel: json['locationLabel'] as String?,
      instructor: ApiInstructorSummary.fromJson(
        json['instructor'] as Map<String, dynamic>,
      ),
      startsAtUtc: DateTime.parse(json['startsAtUtc'] as String).toUtc(),
      endsAtUtc: DateTime.parse(json['endsAtUtc'] as String).toUtc(),
      capacity: (json['capacity'] as int?) ?? 0,
      bookedCount: (json['bookedCount'] as int?) ?? 0,
      remainingCapacity: (json['remainingCapacity'] as int?) ?? 0,
      status: (json['status'] as String?) ?? 'PUBLISHED',
      viewerBookingId: viewerBooking?['id'] as String?,
      viewerBookingStatus: viewerBooking?['status'] as String?,
    );
  }
}

class ApiWeeklySummary {
  const ApiWeeklySummary({
    required this.timezone,
    required this.weekStartDay,
    required this.weekStartUtc,
    required this.weekEndUtc,
    required this.limit,
    required this.used,
    required this.remaining,
  });

  final String timezone;
  final String weekStartDay;
  final DateTime weekStartUtc;
  final DateTime weekEndUtc;
  final int limit;
  final int used;
  final int remaining;

  factory ApiWeeklySummary.fromJson(Map<String, dynamic> json) {
    return ApiWeeklySummary(
      timezone: (json['timezone'] as String?) ?? 'Asia/Kolkata',
      weekStartDay: (json['weekStartDay'] as String?) ?? 'MONDAY',
      weekStartUtc: DateTime.parse(json['weekStartUtc'] as String).toUtc(),
      weekEndUtc: DateTime.parse(json['weekEndUtc'] as String).toUtc(),
      limit: (json['limit'] as int?) ?? 3,
      used: (json['used'] as int?) ?? 0,
      remaining: (json['remaining'] as int?) ?? 0,
    );
  }
}

class ApiBooking {
  const ApiBooking({
    required this.id,
    required this.sessionId,
    required this.userMembershipId,
    required this.status,
    required this.academyWeekStartUtc,
    required this.bookedAtUtc,
    this.cancelledAtUtc,
    this.cancellationReason,
    required this.isCountedTowardWeeklyLimit,
    this.sessionTitle,
    this.sessionCategory,
    this.sessionLevel,
    this.sessionMode,
    this.sessionLocation,
    this.instructorName,
    this.startsAtUtc,
    this.endsAtUtc,
    this.attendanceStatus,
  });

  final String id;
  final String sessionId;
  final String userMembershipId;
  final String status;
  final DateTime academyWeekStartUtc;
  final DateTime bookedAtUtc;
  final DateTime? cancelledAtUtc;
  final String? cancellationReason;
  final bool isCountedTowardWeeklyLimit;
  final String? sessionTitle;
  final String? sessionCategory;
  final String? sessionLevel;
  final String? sessionMode;
  final String? sessionLocation;
  final String? instructorName;
  final DateTime? startsAtUtc;
  final DateTime? endsAtUtc;
  final String? attendanceStatus;

  bool get isUpcoming => status == 'CONFIRMED';
  bool get isCompleted => status == 'ATTENDED' || status == 'NO_SHOW';
  bool get isCancelled =>
      status == 'CANCELLED_BY_CUSTOMER' || status == 'CANCELLED_BY_ACADEMY';

  factory ApiBooking.fromJson(Map<String, dynamic> json) {
    final session = json['session'] as Map<String, dynamic>?;
    final template = session?['template'] as Map<String, dynamic>?;
    final instructor = session?['instructor'] as Map<String, dynamic>?;
    final attendance = json['attendance'] as Map<String, dynamic>?;

    return ApiBooking(
      id: json['id'] as String,
      sessionId: json['sessionId'] as String,
      userMembershipId: (json['userMembershipId'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'CONFIRMED',
      academyWeekStartUtc:
          DateTime.parse(json['academyWeekStartUtc'] as String).toUtc(),
      bookedAtUtc: DateTime.parse(json['bookedAtUtc'] as String).toUtc(),
      cancelledAtUtc: json['cancelledAtUtc'] != null
          ? DateTime.parse(json['cancelledAtUtc'] as String).toUtc()
          : null,
      cancellationReason: json['cancellationReason'] as String?,
      isCountedTowardWeeklyLimit:
          (json['isCountedTowardWeeklyLimit'] as bool?) ?? true,
      sessionTitle: template?['title'] as String?,
      sessionCategory: template?['category'] as String?,
      sessionLevel: template?['level'] as String?,
      sessionMode: session?['mode'] as String?,
      sessionLocation: session?['locationLabel'] as String?,
      instructorName: instructor?['fullName'] as String?,
      startsAtUtc: session?['startsAtUtc'] != null
          ? DateTime.parse(session!['startsAtUtc'] as String).toUtc()
          : null,
      endsAtUtc: session?['endsAtUtc'] != null
          ? DateTime.parse(session!['endsAtUtc'] as String).toUtc()
          : null,
      attendanceStatus: attendance?['status'] as String?,
    );
  }
}

// ============================================================================
// Phase 7: Live Classes (Jitsi) & Recordings DTOs
// ============================================================================

class ApiJoinWindow {
  const ApiJoinWindow({
    required this.joinOpensAtUtc,
    required this.joinClosesAtUtc,
    required this.isJoinWindowOpen,
    required this.openMinutesBefore,
    required this.closeMinutesAfter,
  });

  final DateTime joinOpensAtUtc;
  final DateTime joinClosesAtUtc;
  final bool isJoinWindowOpen;
  final int openMinutesBefore;
  final int closeMinutesAfter;

  factory ApiJoinWindow.fromJson(Map<String, dynamic> json) {
    return ApiJoinWindow(
      joinOpensAtUtc: DateTime.parse(json['joinOpensAtUtc'] as String).toUtc(),
      joinClosesAtUtc: DateTime.parse(json['joinClosesAtUtc'] as String).toUtc(),
      isJoinWindowOpen: (json['isJoinWindowOpen'] as bool?) ?? false,
      openMinutesBefore: (json['openMinutesBefore'] as int?) ?? 15,
      closeMinutesAfter: (json['closeMinutesAfter'] as int?) ?? 30,
    );
  }
}

class ApiOnlineSession {
  const ApiOnlineSession({
    required this.sessionId,
    required this.title,
    this.description,
    this.category,
    required this.level,
    required this.instructor,
    required this.startsAtUtc,
    required this.endsAtUtc,
    required this.capacity,
    required this.bookedCount,
    required this.remainingCapacity,
    required this.sessionStatus,
    required this.liveRoomStatus,
    required this.isLiveNow,
    required this.recordingEnabled,
    this.recordingConsentNotice,
    required this.readyRecordingCount,
    this.viewerBookingId,
    this.viewerBookingStatus,
    required this.hasValidMembership,
    required this.joinWindow,
    required this.canJoin,
    this.ineligibilityReason,
    this.jitsiConfigured = false,
  });

  final String sessionId;
  final String title;
  final String? description;
  final String? category;
  final String level;
  final ApiInstructorSummary instructor;
  final DateTime startsAtUtc;
  final DateTime endsAtUtc;
  final int capacity;
  final int bookedCount;
  final int remainingCapacity;
  final String sessionStatus;
  final String liveRoomStatus;
  final bool isLiveNow;
  final bool recordingEnabled;
  final String? recordingConsentNotice;
  final int readyRecordingCount;
  final String? viewerBookingId;
  final String? viewerBookingStatus;
  final bool hasValidMembership;
  final ApiJoinWindow joinWindow;
  final bool canJoin;
  final String? ineligibilityReason;
  final bool jitsiConfigured;

  bool get isBooked => viewerBookingId != null;
  int get durationMinutes => endsAtUtc.difference(startsAtUtc).inMinutes;
  String get localTimeLabel =>
      DateFormat('hh:mm a').format(startsAtUtc.toLocal());
  String get localDateLabel =>
      DateFormat('EEE, dd MMM').format(startsAtUtc.toLocal());

  factory ApiOnlineSession.fromJson(
    Map<String, dynamic> json, {
    bool defaultJitsiConfigured = false,
  }) {
    final booking = json['viewerBooking'] as Map<String, dynamic>?;
    return ApiOnlineSession(
      sessionId: json['sessionId'] as String,
      title: (json['title'] as String?) ?? 'Online Yoga Session',
      description: json['description'] as String?,
      category: json['category'] as String?,
      level: (json['level'] as String?) ?? 'OPEN',
      instructor: ApiInstructorSummary.fromJson(
        json['instructor'] as Map<String, dynamic>,
      ),
      startsAtUtc: DateTime.parse(json['startsAtUtc'] as String).toUtc(),
      endsAtUtc: DateTime.parse(json['endsAtUtc'] as String).toUtc(),
      capacity: (json['capacity'] as int?) ?? 0,
      bookedCount: (json['bookedCount'] as int?) ?? 0,
      remainingCapacity: (json['remainingCapacity'] as int?) ?? 0,
      sessionStatus: (json['sessionStatus'] as String?) ?? 'PUBLISHED',
      liveRoomStatus: (json['liveRoomStatus'] as String?) ?? 'SCHEDULED',
      isLiveNow: (json['isLiveNow'] as bool?) ?? false,
      recordingEnabled: (json['recordingEnabled'] as bool?) ?? false,
      recordingConsentNotice: json['recordingConsentNotice'] as String?,
      readyRecordingCount: (json['readyRecordingCount'] as int?) ?? 0,
      viewerBookingId: booking?['id'] as String?,
      viewerBookingStatus: booking?['status'] as String?,
      hasValidMembership: (json['hasValidMembership'] as bool?) ?? false,
      joinWindow: ApiJoinWindow.fromJson(
        json['joinWindow'] as Map<String, dynamic>,
      ),
      canJoin: (json['canJoin'] as bool?) ?? false,
      ineligibilityReason: json['ineligibilityReason'] as String?,
      jitsiConfigured:
          (json['jitsiConfigured'] as bool?) ?? defaultJitsiConfigured,
    );
  }
}

class ApiOnlineSessionsResponse {
  const ApiOnlineSessionsResponse({
    required this.jitsiConfigured,
    required this.items,
  });

  final bool jitsiConfigured;
  final List<ApiOnlineSession> items;

  factory ApiOnlineSessionsResponse.fromJson(Map<String, dynamic> json) {
    final configured = (json['jitsiConfigured'] as bool?) ?? false;
    final list = (json['items'] as List<dynamic>? ?? const []);
    return ApiOnlineSessionsResponse(
      jitsiConfigured: configured,
      items: list
          .map(
            (e) => ApiOnlineSession.fromJson(
              e as Map<String, dynamic>,
              defaultJitsiConfigured: configured,
            ),
          )
          .toList(),
    );
  }
}

class ApiLiveJoinCredentials {
  const ApiLiveJoinCredentials({
    required this.sessionId,
    required this.sessionTitle,
    required this.liveRoomId,
    required this.liveRoomStatus,
    required this.serverUrl,
    required this.roomName,
    required this.jwt,
    required this.role,
    required this.isModerator,
    required this.displayName,
    required this.startWithAudioMuted,
    required this.startWithVideoMuted,
    required this.recordingEnabled,
    this.recordingConsentNotice,
    required this.expiresAtUtc,
  });

  final String sessionId;
  final String sessionTitle;
  final String liveRoomId;
  final String liveRoomStatus;
  final String serverUrl;
  final String roomName;
  final String jwt;
  final String role;
  final bool isModerator;
  final String displayName;
  final bool startWithAudioMuted;
  final bool startWithVideoMuted;
  final bool recordingEnabled;
  final String? recordingConsentNotice;
  final DateTime expiresAtUtc;

  factory ApiLiveJoinCredentials.fromJson(Map<String, dynamic> json) {
    return ApiLiveJoinCredentials(
      sessionId: json['sessionId'] as String,
      sessionTitle: (json['sessionTitle'] as String?) ?? 'GVYA Live Class',
      liveRoomId: json['liveRoomId'] as String,
      liveRoomStatus: (json['liveRoomStatus'] as String?) ?? 'OPEN',
      serverUrl: json['serverUrl'] as String,
      roomName: json['roomName'] as String,
      jwt: json['jwt'] as String,
      role: (json['role'] as String?) ?? 'CUSTOMER',
      isModerator: (json['isModerator'] as bool?) ?? false,
      displayName: (json['displayName'] as String?) ?? 'GVYA Member',
      startWithAudioMuted: (json['startWithAudioMuted'] as bool?) ?? true,
      startWithVideoMuted: (json['startWithVideoMuted'] as bool?) ?? false,
      recordingEnabled: (json['recordingEnabled'] as bool?) ?? false,
      recordingConsentNotice: json['recordingConsentNotice'] as String?,
      expiresAtUtc: DateTime.parse(json['expiresAtUtc'] as String).toUtc(),
    );
  }
}

class ApiRecording {
  const ApiRecording({
    required this.id,
    required this.sessionId,
    required this.sessionTitle,
    this.category,
    required this.level,
    required this.instructor,
    required this.title,
    this.description,
    required this.status,
    required this.accessScope,
    this.durationSeconds,
    this.recordedAtUtc,
    this.availableFromUtc,
    this.expiresAtUtc,
    required this.canPlay,
    this.unavailableReason,
  });

  final String id;
  final String sessionId;
  final String sessionTitle;
  final String? category;
  final String level;
  final ApiInstructorSummary instructor;
  final String title;
  final String? description;
  final String status; // PENDING | PROCESSING | READY | FAILED | EXPIRED | DELETED
  final String accessScope;
  final int? durationSeconds;
  final DateTime? recordedAtUtc;
  final DateTime? availableFromUtc;
  final DateTime? expiresAtUtc;
  final bool canPlay;
  final String? unavailableReason;

  String get durationLabel {
    if (durationSeconds == null || durationSeconds! <= 0) return 'Duration pending';
    final mins = (durationSeconds! / 60).round();
    return '$mins min';
  }

  String get recordedDateLabel {
    if (recordedAtUtc == null) return 'Recording pending';
    return DateFormat('EEE, dd MMM yyyy').format(recordedAtUtc!.toLocal());
  }

  factory ApiRecording.fromJson(Map<String, dynamic> json) {
    return ApiRecording(
      id: json['id'] as String,
      sessionId: json['sessionId'] as String,
      sessionTitle: (json['sessionTitle'] as String?) ?? 'Yoga Session',
      category: json['category'] as String?,
      level: (json['level'] as String?) ?? 'OPEN',
      instructor: ApiInstructorSummary.fromJson(
        json['instructor'] as Map<String, dynamic>,
      ),
      title: (json['title'] as String?) ?? 'Session Recording',
      description: json['description'] as String?,
      status: (json['status'] as String?) ?? 'PENDING',
      accessScope: (json['accessScope'] as String?) ?? 'BOOKED_CUSTOMERS_ONLY',
      durationSeconds: json['durationSeconds'] as int?,
      recordedAtUtc: json['recordedAtUtc'] != null
          ? DateTime.parse(json['recordedAtUtc'] as String).toUtc()
          : null,
      availableFromUtc: json['availableFromUtc'] != null
          ? DateTime.parse(json['availableFromUtc'] as String).toUtc()
          : null,
      expiresAtUtc: json['expiresAtUtc'] != null
          ? DateTime.parse(json['expiresAtUtc'] as String).toUtc()
          : null,
      canPlay: (json['canPlay'] as bool?) ?? false,
      unavailableReason: json['unavailableReason'] as String?,
    );
  }
}

class ApiRecordingsResponse {
  const ApiRecordingsResponse({
    required this.storageConfigured,
    required this.items,
  });

  final bool storageConfigured;
  final List<ApiRecording> items;

  factory ApiRecordingsResponse.fromJson(Map<String, dynamic> json) {
    final list = (json['items'] as List<dynamic>? ?? const []);
    return ApiRecordingsResponse(
      storageConfigured: (json['storageConfigured'] as bool?) ?? false,
      items: list
          .map((e) => ApiRecording.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }
}

class ApiRecordingPlayback {
  const ApiRecordingPlayback({
    required this.recordingId,
    required this.playbackUrl,
    required this.contentType,
    required this.expiresAtUtc,
    required this.expiresInSeconds,
  });

  final String recordingId;
  final String playbackUrl;
  final String contentType;
  final DateTime expiresAtUtc;
  final int expiresInSeconds;

  factory ApiRecordingPlayback.fromJson(Map<String, dynamic> json) {
    return ApiRecordingPlayback(
      recordingId: json['recordingId'] as String,
      playbackUrl: json['playbackUrl'] as String,
      contentType: (json['contentType'] as String?) ?? 'video/mp4',
      expiresAtUtc: DateTime.parse(json['expiresAtUtc'] as String).toUtc(),
      expiresInSeconds: (json['expiresInSeconds'] as int?) ?? 300,
    );
  }
}

class ApiInstructorOnlineSession {
  const ApiInstructorOnlineSession({
    required this.sessionId,
    required this.title,
    this.category,
    required this.level,
    required this.instructor,
    required this.startsAtUtc,
    required this.endsAtUtc,
    required this.sessionStatus,
    required this.bookedCount,
    required this.capacity,
    this.liveRoomId,
    required this.liveRoomStatus,
    required this.recordingEnabled,
    required this.uniqueJoinedCount,
    required this.recordingsCount,
  });

  final String sessionId;
  final String title;
  final String? category;
  final String level;
  final ApiInstructorSummary instructor;
  final DateTime startsAtUtc;
  final DateTime endsAtUtc;
  final String sessionStatus;
  final int bookedCount;
  final int capacity;
  final String? liveRoomId;
  final String liveRoomStatus;
  final bool recordingEnabled;
  final int uniqueJoinedCount;
  final int recordingsCount;

  String get localDateLabel =>
      DateFormat('EEE, dd MMM').format(startsAtUtc.toLocal());
  String get localTimeLabel =>
      DateFormat('hh:mm a').format(startsAtUtc.toLocal());

  factory ApiInstructorOnlineSession.fromJson(Map<String, dynamic> json) {
    return ApiInstructorOnlineSession(
      sessionId: json['sessionId'] as String,
      title: (json['title'] as String?) ?? 'Online Class',
      category: json['category'] as String?,
      level: (json['level'] as String?) ?? 'OPEN',
      instructor: ApiInstructorSummary.fromJson(
        json['instructor'] as Map<String, dynamic>,
      ),
      startsAtUtc: DateTime.parse(json['startsAtUtc'] as String).toUtc(),
      endsAtUtc: DateTime.parse(json['endsAtUtc'] as String).toUtc(),
      sessionStatus: (json['sessionStatus'] as String?) ?? 'PUBLISHED',
      bookedCount: (json['bookedCount'] as int?) ?? 0,
      capacity: (json['capacity'] as int?) ?? 0,
      liveRoomId: json['liveRoomId'] as String?,
      liveRoomStatus: (json['liveRoomStatus'] as String?) ?? 'SCHEDULED',
      recordingEnabled: (json['recordingEnabled'] as bool?) ?? false,
      uniqueJoinedCount: (json['uniqueJoinedCount'] as int?) ?? 0,
      recordingsCount: (json['recordingsCount'] as int?) ?? 0,
    );
  }
}

class ApiRoomParticipantItem {
  const ApiRoomParticipantItem({
    required this.userId,
    required this.fullName,
    required this.role,
    required this.joinCount,
    required this.totalDurationSeconds,
    required this.isCurrentlyActive,
    required this.eventSources,
    this.attendanceStatus,
    this.attendanceSource,
  });

  final String userId;
  final String fullName;
  final String role;
  final int joinCount;
  final int totalDurationSeconds;
  final bool isCurrentlyActive;
  final List<String> eventSources;
  final String? attendanceStatus;
  final String? attendanceSource;

  String get durationLabel {
    if (totalDurationSeconds < 60) return '${totalDurationSeconds}s';
    final mins = totalDurationSeconds ~/ 60;
    return '${mins}m';
  }

  factory ApiRoomParticipantItem.fromJson(Map<String, dynamic> json) {
    return ApiRoomParticipantItem(
      userId: json['userId'] as String,
      fullName: (json['fullName'] as String?) ?? 'Participant',
      role: (json['role'] as String?) ?? 'CUSTOMER',
      joinCount: (json['joinCount'] as int?) ?? 1,
      totalDurationSeconds: (json['totalDurationSeconds'] as int?) ?? 0,
      isCurrentlyActive: (json['isCurrentlyActive'] as bool?) ?? false,
      eventSources: (json['eventSources'] as List<dynamic>? ?? const [])
          .map((e) => e.toString())
          .toList(),
      attendanceStatus: json['attendanceStatus'] as String?,
      attendanceSource: json['attendanceSource'] as String?,
    );
  }
}

class ApiRoomParticipantsSummary {
  const ApiRoomParticipantsSummary({
    required this.sessionId,
    this.liveRoomId,
    required this.liveRoomStatus,
    required this.uniqueParticipantCount,
    required this.bookedCount,
    required this.presentCount,
    required this.attendanceVerificationNote,
    required this.participants,
  });

  final String sessionId;
  final String? liveRoomId;
  final String liveRoomStatus;
  final int uniqueParticipantCount;
  final int bookedCount;
  final int presentCount;
  final String attendanceVerificationNote;
  final List<ApiRoomParticipantItem> participants;

  factory ApiRoomParticipantsSummary.fromJson(Map<String, dynamic> json) {
    final list = (json['participants'] as List<dynamic>? ?? const []);
    return ApiRoomParticipantsSummary(
      sessionId: json['sessionId'] as String,
      liveRoomId: json['liveRoomId'] as String?,
      liveRoomStatus: (json['liveRoomStatus'] as String?) ?? 'SCHEDULED',
      uniqueParticipantCount: (json['uniqueParticipantCount'] as int?) ?? 0,
      bookedCount: (json['bookedCount'] as int?) ?? 0,
      presentCount: (json['presentCount'] as int?) ?? 0,
      attendanceVerificationNote:
          (json['attendanceVerificationNote'] as String?) ?? '',
      participants: list
          .map((e) => ApiRoomParticipantItem.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }
}
