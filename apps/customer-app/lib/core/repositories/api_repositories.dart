import '../models/api_models.dart';
import '../network/api_client.dart';

class UserRepository {
  const UserRepository(this._client);
  final ApiClient _client;

  Future<ApiUserProfile> getMe() async {
    final json = await _client.get('/users/me') as Map<String, dynamic>;
    return ApiUserProfile.fromJson(json);
  }

  Future<ApiUserProfile> updateMe({
    String? fullName,
    String? phone,
    String? preferredDisplayTimezone,
  }) async {
    final body = <String, dynamic>{
      if (fullName != null) 'fullName': fullName.trim(),
      if (phone != null) 'phone': phone.trim(),
      'preferredDisplayTimezone': ?preferredDisplayTimezone,
    };
    final json =
        await _client.patch('/users/me', body: body) as Map<String, dynamic>;
    return ApiUserProfile.fromJson(json);
  }
}

class AcademyRepository {
  const AcademyRepository(this._client);
  final ApiClient _client;

  Future<ApiAcademyConfig> getConfig() async {
    final json = await _client.get('/academy/config') as Map<String, dynamic>;
    return ApiAcademyConfig.fromJson(json);
  }
}

class ClassesRepository {
  const ClassesRepository(this._client);
  final ApiClient _client;

  Future<List<ApiClassSession>> listPublishedSessions({
    DateTime? fromUtc,
    DateTime? toUtc,
    String? mode,
    String? level,
    String? category,
    int limit = 50,
  }) async {
    final params = <String, String>{
      'limit': limit.toString(),
      if (fromUtc != null) 'fromUtc': fromUtc.toUtc().toIso8601String(),
      if (toUtc != null) 'toUtc': toUtc.toUtc().toIso8601String(),
      'mode': ?mode,
      'level': ?level,
      'category': ?category,
    };
    final json = await _client.get('/classes/sessions', queryParameters: params)
        as Map<String, dynamic>;
    final items = (json['items'] as List<dynamic>? ?? const []);
    return items
        .map((e) => ApiClassSession.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<ApiClassSession> getSessionDetails(String sessionId) async {
    final json = await _client.get('/classes/sessions/$sessionId')
        as Map<String, dynamic>;
    return ApiClassSession.fromJson(json);
  }
}

class MembershipsRepository {
  const MembershipsRepository(this._client);
  final ApiClient _client;

  Future<List<ApiMembershipPlan>> listActivePlans() async {
    final list = await _client.get('/membership-plans') as List<dynamic>;
    return list
        .map((e) => ApiMembershipPlan.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<ApiUserMembership>> getMyMemberships() async {
    final list = await _client.get('/memberships/me') as List<dynamic>;
    return list
        .map((e) => ApiUserMembership.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<ApiCreditLedgerEntry>> getCreditLedger(String membershipId) async {
    final list = await _client.get('/memberships/me/$membershipId/credits')
        as List<dynamic>;
    return list
        .map((e) => ApiCreditLedgerEntry.fromJson(e as Map<String, dynamic>))
        .toList();
  }
}

class BookingsRepository {
  const BookingsRepository(this._client);
  final ApiClient _client;

  Future<List<ApiBooking>> getMyBookings() async {
    final list = await _client.get('/bookings/me') as List<dynamic>;
    return list
        .map((e) => ApiBooking.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<ApiWeeklySummary> getWeeklySummary() async {
    final json = await _client.get('/bookings/me/weekly-summary')
        as Map<String, dynamic>;
    return ApiWeeklySummary.fromJson(json);
  }

  /// Creates a booking on NestJS using an explicit `Idempotency-Key` header.
  /// Never assumes success until the backend responds 201.
  Future<ApiBooking> createBooking({
    required String sessionId,
    required String idempotencyKey,
  }) async {
    final json = await _client.post(
      '/bookings',
      body: {'sessionId': sessionId},
      headers: {'Idempotency-Key': idempotencyKey},
    ) as Map<String, dynamic>;
    return ApiBooking.fromJson(json);
  }

  Future<ApiBooking> cancelBooking({
    required String bookingId,
    String? reason,
  }) async {
    final json = await _client.post(
      '/bookings/$bookingId/cancel',
      body: {
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    ) as Map<String, dynamic>;
    return ApiBooking.fromJson(json);
  }
}

class LiveClassesRepository {
  const LiveClassesRepository(this._client);
  final ApiClient _client;

  Future<ApiOnlineSessionsResponse> listOnlineSessions() async {
    final json =
        await _client.get('/live-classes/sessions') as Map<String, dynamic>;
    return ApiOnlineSessionsResponse.fromJson(json);
  }

  Future<ApiOnlineSession> getOnlineSessionDetails(String sessionId) async {
    final json = await _client.get('/live-classes/sessions/$sessionId')
        as Map<String, dynamic>;
    return ApiOnlineSession.fromJson(json);
  }

  /// Requests short-lived Jitsi credentials for an authorized booked customer.
  /// JWT is never logged or persisted to disk.
  Future<ApiLiveJoinCredentials> requestCustomerJoinToken(
    String sessionId,
  ) async {
    final json = await _client.post('/live-classes/sessions/$sessionId/token')
        as Map<String, dynamic>;
    return ApiLiveJoinCredentials.fromJson(json);
  }

  /// Reports idempotent client-side join/leave/rejoin event (advisory only).
  Future<void> reportParticipantEvent({
    required String sessionId,
    required String eventType,
    required String clientEventId,
  }) async {
    await _client.post(
      '/live-classes/sessions/$sessionId/events',
      body: {
        'eventType': eventType,
        'clientEventId': clientEventId,
        'occurredAtUtc': DateTime.now().toUtc().toIso8601String(),
      },
    );
  }

  Future<List<ApiInstructorOnlineSession>> listInstructorOnlineSessions() async {
    final json = await _client.get('/instructor/live-classes/sessions')
        as Map<String, dynamic>;
    final list = (json['items'] as List<dynamic>? ?? const []);
    return list
        .map((e) =>
            ApiInstructorOnlineSession.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<ApiLiveJoinCredentials> requestInstructorHostToken(
    String sessionId,
  ) async {
    final json = await _client.post(
      '/instructor/live-classes/sessions/$sessionId/host-token',
    ) as Map<String, dynamic>;
    return ApiLiveJoinCredentials.fromJson(json);
  }

  Future<void> endLiveSession(String sessionId) async {
    await _client.post('/instructor/live-classes/sessions/$sessionId/end');
  }

  Future<ApiRoomParticipantsSummary> getRoomParticipants(
    String sessionId,
  ) async {
    final json = await _client.get(
      '/instructor/live-classes/sessions/$sessionId/participants',
    ) as Map<String, dynamic>;
    return ApiRoomParticipantsSummary.fromJson(json);
  }

  Future<ApiRecordingsResponse> listRecordings() async {
    final json = await _client.get('/recordings') as Map<String, dynamic>;
    return ApiRecordingsResponse.fromJson(json);
  }

  Future<ApiRecording> getRecordingDetails(String recordingId) async {
    final json =
        await _client.get('/recordings/$recordingId') as Map<String, dynamic>;
    return ApiRecording.fromJson(json);
  }

  /// Requests a freshly signed short-lived playback URL for an authorized recording.
  Future<ApiRecordingPlayback> requestPlaybackUrl(String recordingId) async {
    final json = await _client.post('/recordings/$recordingId/playback-url')
        as Map<String, dynamic>;
    return ApiRecordingPlayback.fromJson(json);
  }
}
