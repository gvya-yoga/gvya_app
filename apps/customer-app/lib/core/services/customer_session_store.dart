import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import '../models/api_models.dart';
import '../network/api_exception.dart';
import '../services/app_services.dart';

/// Authoritative client-side cache of data loaded from the GVYA NestJS API.
/// Cleared completely on logout / account switch.
class CustomerSessionStore extends ChangeNotifier {
  CustomerSessionStore({required this.services});

  final AppServices services;
  final Uuid _uuid = const Uuid();

  bool _isLoading = false;
  String? _errorMessage;

  ApiUserProfile? _profile;
  ApiAcademyConfig? _academyConfig;
  List<ApiMembershipPlan> _plans = const [];
  List<ApiUserMembership> _memberships = const [];
  List<ApiClassSession> _sessions = const [];
  List<ApiBooking> _bookings = const [];
  ApiWeeklySummary? _weeklySummary;
  List<ApiOnlineSession> _onlineSessions = const [];
  bool _jitsiConfigured = false;
  List<ApiRecording> _recordings = const [];
  bool _storageConfigured = false;
  String? _liveErrorMessage;

  bool _isBookingInFlight = false;
  bool _isCancelInFlight = false;
  final Map<String, String> _pendingIdempotencyKeys = {};

  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  String? get liveErrorMessage => _liveErrorMessage;
  bool get isBookingInFlight => _isBookingInFlight;
  bool get isCancelInFlight => _isCancelInFlight;

  ApiUserProfile? get profile => _profile;
  ApiAcademyConfig? get academyConfig => _academyConfig;
  List<ApiMembershipPlan> get plans => _plans;
  List<ApiUserMembership> get memberships => _memberships;
  List<ApiClassSession> get sessions => _sessions;
  List<ApiBooking> get bookings => _bookings;
  ApiWeeklySummary? get weeklySummary => _weeklySummary;
  List<ApiOnlineSession> get onlineSessions => _onlineSessions;
  bool get jitsiConfigured => _jitsiConfigured;
  List<ApiRecording> get recordings => _recordings;
  bool get storageConfigured => _storageConfigured;

  ApiUserMembership? get activeMembership {
    final now = DateTime.now().toUtc();
    for (final m in _memberships) {
      if (m.isActive && !m.validToUtc.isBefore(now)) {
        return m;
      }
    }
    return null;
  }

  int get availableCredits => activeMembership?.creditBalance ?? 0;

  List<ApiClassSession> get todaysSessions {
    final now = DateTime.now();
    return _sessions.where((s) {
      final local = s.startsAtUtc.toLocal();
      return local.year == now.year &&
          local.month == now.month &&
          local.day == now.day;
    }).toList();
  }

  ApiBooking? findUpcomingBookingForSession(String sessionId) {
    for (final b in _bookings) {
      if (b.sessionId == sessionId && b.isUpcoming) {
        return b;
      }
    }
    return null;
  }

  Future<void> loadAll() async {
    if (_isLoading) return;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final now = DateTime.now().toUtc();
      final fromUtc = DateTime.utc(now.year, now.month, now.day)
          .subtract(const Duration(days: 1));
      final toUtc = fromUtc.add(const Duration(days: 14));

      final results = await Future.wait<dynamic>([
        services.users.getMe(),
        services.academy.getConfig(),
        services.memberships.listActivePlans(),
        services.memberships.getMyMemberships(),
        services.classes.listPublishedSessions(
          fromUtc: fromUtc,
          toUtc: toUtc,
          limit: 100,
        ),
        services.bookings.getMyBookings(),
        services.bookings.getWeeklySummary(),
      ]);

      _profile = results[0] as ApiUserProfile;
      _academyConfig = results[1] as ApiAcademyConfig;
      _plans = results[2] as List<ApiMembershipPlan>;
      _memberships = results[3] as List<ApiUserMembership>;
      _sessions = results[4] as List<ApiClassSession>;
      _bookings = results[5] as List<ApiBooking>;
      _weeklySummary = results[6] as ApiWeeklySummary;
      await refreshLiveClassesAndRecordings(notify: false);
    } on ApiException catch (e) {
      _errorMessage = e.message;
    } catch (_) {
      _errorMessage = 'Unable to load your studio data. Please try again.';
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<void> refreshBookingsAndSessions() async {
    final now = DateTime.now().toUtc();
    final fromUtc = DateTime.utc(now.year, now.month, now.day)
        .subtract(const Duration(days: 1));
    final toUtc = fromUtc.add(const Duration(days: 14));

    final results = await Future.wait<dynamic>([
      services.classes.listPublishedSessions(
        fromUtc: fromUtc,
        toUtc: toUtc,
        limit: 100,
      ),
      services.bookings.getMyBookings(),
      services.bookings.getWeeklySummary(),
      services.memberships.getMyMemberships(),
    ]);

    _sessions = results[0] as List<ApiClassSession>;
    _bookings = results[1] as List<ApiBooking>;
    _weeklySummary = results[2] as ApiWeeklySummary;
    _memberships = results[3] as List<ApiUserMembership>;
    await refreshLiveClassesAndRecordings(notify: false);
    notifyListeners();
  }

  Future<void> refreshLiveClassesAndRecordings({bool notify = true}) async {
    try {
      final results = await Future.wait<dynamic>([
        services.liveClasses.listOnlineSessions(),
        services.liveClasses.listRecordings(),
      ]);
      final onlineRes = results[0] as ApiOnlineSessionsResponse;
      final recRes = results[1] as ApiRecordingsResponse;
      _onlineSessions = onlineRes.items;
      _jitsiConfigured = onlineRes.jitsiConfigured;
      _recordings = recRes.items;
      _storageConfigured = recRes.storageConfigured;
      _liveErrorMessage = null;
    } on ApiException catch (e) {
      _liveErrorMessage = e.message;
    } catch (_) {
      _liveErrorMessage = 'Unable to load live classes and recordings.';
    }
    if (notify) {
      notifyListeners();
    }
  }

  /// Best-effort advisory participant event report.
  void reportLiveEventSafely({
    required String sessionId,
    required String eventType,
    required String clientEventId,
  }) {
    services.liveClasses
        .reportParticipantEvent(
          sessionId: sessionId,
          eventType: eventType,
          clientEventId: clientEventId,
        )
        .catchError((_) {});
  }

  Future<ApiClassSession> fetchSessionDetails(String sessionId) {
    return services.classes.getSessionDetails(sessionId);
  }

  Future<List<ApiCreditLedgerEntry>> fetchCreditLedger(String membershipId) {
    return services.memberships.getCreditLedger(membershipId);
  }

  /// Creates a real booking on NestJS using an explicit `Idempotency-Key`.
  /// Reuses the same key if retried after a transient failure for the same session.
  Future<ApiBooking> createBooking(String sessionId) async {
    if (_isBookingInFlight) {
      throw const ApiException(
        code: 'BOOKING_IN_FLIGHT',
        message: 'A booking request is already in progress.',
        statusCode: 409,
      );
    }

    _isBookingInFlight = true;
    notifyListeners();

    final idempotencyKey =
        _pendingIdempotencyKeys.putIfAbsent(sessionId, () => _uuid.v4());

    try {
      final created = await services.bookings.createBooking(
        sessionId: sessionId,
        idempotencyKey: idempotencyKey,
      );
      _pendingIdempotencyKeys.remove(sessionId);
      await refreshBookingsAndSessions();
      return created;
    } on ApiException catch (e) {
      // Clear key on definitive 4xx domain rejections so a future fresh attempt can run.
      if (e.statusCode >= 400 && e.statusCode < 500) {
        _pendingIdempotencyKeys.remove(sessionId);
      }
      rethrow;
    } finally {
      _isBookingInFlight = false;
      notifyListeners();
    }
  }

  Future<ApiBooking> cancelBooking({
    required String bookingId,
    String? reason,
  }) async {
    if (_isCancelInFlight) {
      throw const ApiException(
        code: 'CANCEL_IN_FLIGHT',
        message: 'A cancellation request is already in progress.',
        statusCode: 409,
      );
    }
    _isCancelInFlight = true;
    notifyListeners();
    try {
      final cancelled = await services.bookings.cancelBooking(
        bookingId: bookingId,
        reason: reason,
      );
      await refreshBookingsAndSessions();
      return cancelled;
    } finally {
      _isCancelInFlight = false;
      notifyListeners();
    }
  }

  Future<ApiUserProfile> updateProfile({
    String? fullName,
    String? phone,
    String? preferredDisplayTimezone,
  }) async {
    final updated = await services.users.updateMe(
      fullName: fullName,
      phone: phone,
      preferredDisplayTimezone: preferredDisplayTimezone,
    );
    _profile = updated;
    notifyListeners();
    return updated;
  }

  void clear() {
    _isLoading = false;
    _errorMessage = null;
    _profile = null;
    _academyConfig = null;
    _plans = const [];
    _memberships = const [];
    _sessions = const [];
    _bookings = const [];
    _weeklySummary = null;
    _onlineSessions = const [];
    _jitsiConfigured = false;
    _recordings = const [];
    _storageConfigured = false;
    _liveErrorMessage = null;
    _isBookingInFlight = false;
    _pendingIdempotencyKeys.clear();
    notifyListeners();
  }
}
