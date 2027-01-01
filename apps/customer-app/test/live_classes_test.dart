import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gvya_customer_app/app.dart';
import 'package:gvya_customer_app/core/models/api_models.dart';
import 'package:gvya_customer_app/core/network/api_client.dart';
import 'package:gvya_customer_app/core/repositories/api_repositories.dart';
import 'package:gvya_customer_app/core/repositories/auth_service.dart';
import 'package:gvya_customer_app/core/services/app_services.dart';
import 'package:gvya_customer_app/core/services/live_meeting_launcher.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class _TestAuth implements AuthGateway {
  final _ctrl = StreamController<bool>.broadcast();
  @override
  Stream<bool> get authStateChanges => _ctrl.stream;
  @override
  bool get isSignedIn => true;
  @override
  String? get currentEmail => 'user@gvya.example';
  @override
  Future<String?> getIdToken({bool forceRefresh = false}) async => 'tok';
  @override
  Future<void> signInWithEmailAndPassword({required String email, required String password}) async {}
  @override
  Future<void> registerWithEmailAndPassword({required String fullName, required String email, required String password}) async {}
  @override
  Future<void> sendPasswordResetEmail(String email) async {}
  @override
  Future<void> signOut() async {}
}

class _CapturingMeetingLauncher implements LiveMeetingLauncher {
  int joinCalls = 0;
  VoidCallback? lastTerminated;
  bool shouldFail = false;

  @override
  Future<LiveMeetingResult> joinMeeting({
    required ApiLiveJoinCredentials credentials,
    String? userEmail,
    VoidCallback? onConferenceJoined,
    void Function(Object? error)? onConferenceTerminated,
    VoidCallback? onReadyToClose,
  }) async {
    joinCalls += 1;
    if (shouldFail) {
      return const LiveMeetingResult(
        outcome: LiveMeetingLaunchOutcome.failed,
        errorMessage: 'Unable to open the live video room.',
      );
    }
    onConferenceJoined?.call();
    lastTerminated = () => onConferenceTerminated?.call('network-lost');
    return const LiveMeetingResult(outcome: LiveMeetingLaunchOutcome.joined);
  }

  @override
  Future<void> hangUp() async {}
}

AppServices _buildLiveServices({
  String role = 'CUSTOMER',
  bool jitsiConfigured = true,
  bool failToken = false,
  List<String>? reportedEvents,
  _CapturingMeetingLauncher? launcher,
}) {
  final auth = _TestAuth();
  final now = DateTime.now().toUtc();
  final start = now.subtract(const Duration(minutes: 5));
  final end = now.add(const Duration(minutes: 55));

  final onlineSessionJson = {
    'sessionId': 'ses-live-1',
    'title': 'Pranayama Morning Live',
    'description': 'Guided breathwork live.',
    'category': 'Pranayama',
    'level': 'OPEN',
    'instructor': {'id': 'inst-1', 'fullName': 'Acharya Vijay'},
    'startsAtUtc': start.toIso8601String(),
    'endsAtUtc': end.toIso8601String(),
    'capacity': 20,
    'bookedCount': 8,
    'remainingCapacity': 12,
    'sessionStatus': 'PUBLISHED',
    'liveRoomStatus': 'OPEN',
    'isLiveNow': true,
    'jitsiConfigured': jitsiConfigured,
    'recordingEnabled': true,
    'recordingConsentNotice': 'This session may be recorded.',
    'readyRecordingCount': 1,
    'viewerBooking': {'id': 'bk-1', 'status': 'CONFIRMED'},
    'hasValidMembership': true,
    'joinWindow': {
      'joinOpensAtUtc': start.subtract(const Duration(minutes: 15)).toIso8601String(),
      'joinClosesAtUtc': end.add(const Duration(minutes: 30)).toIso8601String(),
      'isJoinWindowOpen': true,
      'openMinutesBefore': 15,
      'closeMinutesAfter': 30,
    },
    'canJoin': jitsiConfigured,
    'ineligibilityReason': jitsiConfigured ? null : 'Live video service is not currently configured.',
  };

  final expiredRecordingJson = {
    'id': 'rec-exp-1',
    'sessionId': 'ses-live-1',
    'sessionTitle': 'Pranayama Morning Live',
    'level': 'OPEN',
    'instructor': {'id': 'inst-1', 'fullName': 'Acharya Vijay'},
    'title': 'Expired Breathwork Replay',
    'status': 'EXPIRED',
    'accessScope': 'BOOKED_CUSTOMERS_ONLY',
    'durationSeconds': 2400,
    'recordedAtUtc': now.subtract(const Duration(days: 100)).toIso8601String(),
    'expiresAtUtc': now.subtract(const Duration(days: 10)).toIso8601String(),
    'canPlay': false,
    'unavailableReason': 'This recording has expired and is no longer available.',
  };

  final httpClient = MockClient((req) async {
    final p = req.url.path;
    if (p.endsWith('/users/me')) {
      return http.Response(
        jsonEncode({
          'id': 'u-1',
          'email': 'user@gvya.example',
          'emailVerified': true,
          'fullName': 'Test Yogi',
          'role': role,
          'status': 'ACTIVE',
        }),
        200,
      );
    }
    if (p.endsWith('/academy/config')) {
      return http.Response(
        jsonEncode({
          'academyName': 'GVYA',
          'timezone': 'Asia/Kolkata',
          'weekStartDay': 'MONDAY',
          'maxBookingsPerWeek': 3,
        }),
        200,
      );
    }
    if (p.endsWith('/membership-plans') || p.endsWith('/memberships/me') || p.endsWith('/bookings/me')) {
      return http.Response('[]', 200);
    }
    if (p.endsWith('/classes/sessions')) {
      return http.Response(jsonEncode({'items': [], 'pagination': {'page': 1, 'limit': 50, 'total': 0}}), 200);
    }
    if (p.endsWith('/bookings/me/weekly-summary')) {
      return http.Response(
        jsonEncode({
          'timezone': 'Asia/Kolkata',
          'weekStartDay': 'MONDAY',
          'weekStartUtc': start.toIso8601String(),
          'weekEndUtc': end.toIso8601String(),
          'limit': 3,
          'used': 1,
          'remaining': 2,
        }),
        200,
      );
    }
    if (p.endsWith('/live-classes/sessions') && req.method == 'GET') {
      return http.Response(
        jsonEncode({'jitsiConfigured': jitsiConfigured, 'items': [onlineSessionJson]}),
        200,
      );
    }
    if (p.endsWith('/live-classes/sessions/ses-live-1') && req.method == 'GET') {
      return http.Response(jsonEncode(onlineSessionJson), 200);
    }
    if (p.endsWith('/live-classes/sessions/ses-live-1/token') && req.method == 'POST') {
      if (failToken) {
        return http.Response(
          jsonEncode({
            'error': {
              'code': 'LIVE_CLASS_UNAVAILABLE',
              'message': 'Jitsi server unavailable',
            },
          }),
          503,
        );
      }
      return http.Response(
        jsonEncode({
          'sessionId': 'ses-live-1',
          'sessionTitle': 'Pranayama Morning Live',
          'liveRoomId': 'room-1',
          'liveRoomStatus': 'OPEN',
          'serverUrl': 'https://jitsi.gvya.test',
          'roomName': 'gvya-test-room',
          'jwt': 'eyJhbGciOiJIUzI1NiJ9.eyJtb2RlcmF0b3IiOmZhbHNlfQ.sig',
          'role': 'CUSTOMER',
          'isModerator': false,
          'displayName': 'Test Yogi',
          'startWithAudioMuted': true,
          'startWithVideoMuted': false,
          'recordingEnabled': true,
          'expiresAtUtc': end.toIso8601String(),
        }),
        200,
      );
    }
    if (p.endsWith('/live-classes/sessions/ses-live-1/events') && req.method == 'POST') {
      final body = jsonDecode(req.body) as Map<String, dynamic>;
      reportedEvents?.add(body['eventType'] as String);
      return http.Response(jsonEncode({'deduplicated': false}), 200);
    }
    if (p.endsWith('/recordings') && req.method == 'GET') {
      return http.Response(
        jsonEncode({'storageConfigured': true, 'items': [expiredRecordingJson]}),
        200,
      );
    }
    if (p.endsWith('/recordings/rec-exp-1') && req.method == 'GET') {
      return http.Response(jsonEncode(expiredRecordingJson), 200);
    }
    if (p.endsWith('/instructor/live-classes/sessions')) {
      return http.Response(
        jsonEncode({
          'jitsiConfigured': jitsiConfigured,
          'items': [
            {
              'sessionId': 'ses-live-1',
              'title': 'Pranayama Morning Live',
              'level': 'OPEN',
              'instructor': {'id': 'inst-1', 'fullName': 'Acharya Vijay'},
              'startsAtUtc': start.toIso8601String(),
              'endsAtUtc': end.toIso8601String(),
              'sessionStatus': 'PUBLISHED',
              'bookedCount': 8,
              'capacity': 20,
              'liveRoomId': 'room-1',
              'liveRoomStatus': 'OPEN',
              'recordingEnabled': true,
              'uniqueJoinedCount': 5,
              'recordingsCount': 1,
            },
          ],
        }),
        200,
      );
    }
    return http.Response('{}', 404);
  });

  final apiClient = ApiClient(
    baseUrl: 'http://localhost:3000/api/v1',
    tokenProvider: ({bool forceRefresh = false}) => auth.getIdToken(),
    httpClient: httpClient,
  );

  return AppServices(
    authGateway: auth,
    apiClient: apiClient,
    users: UserRepository(apiClient),
    academy: AcademyRepository(apiClient),
    classes: ClassesRepository(apiClient),
    memberships: MembershipsRepository(apiClient),
    bookings: BookingsRepository(apiClient),
    liveClasses: LiveClassesRepository(apiClient),
    meetingLauncher: launcher ?? _CapturingMeetingLauncher(),
  );
}

void main() {
  testWidgets('Yoga Live joins securely and handles disconnect/rejoin cleanly', (
    tester,
  ) async {
    final events = <String>[];
    final launcher = _CapturingMeetingLauncher();
    final services = _buildLiveServices(reportedEvents: events, launcher: launcher);

    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Yoga Live'));
    await tester.pumpAndSettle();
    expect(find.text('Pranayama Morning Live'), findsOneWidget);
    expect(find.text('LIVE NOW'), findsWidgets);

    await tester.tap(find.text('Pranayama Morning Live'));
    await tester.pumpAndSettle();
    expect(find.text('This session may be recorded.'), findsOneWidget);

    await tester.tap(find.text('Join Live Class'));
    await tester.pumpAndSettle();
    expect(launcher.joinCalls, 1);
    expect(events, contains('JOINED'));
    expect(find.text('In Live Session'), findsOneWidget);

    // Simulate network drop callback
    launcher.lastTerminated?.call();
    await tester.pumpAndSettle();
    expect(events, contains('LEFT'));
    expect(find.textContaining('Disconnected from the live room'), findsOneWidget);
    expect(find.text('Rejoin Live Class'), findsOneWidget);
  });

  testWidgets('Yoga Live displays failure cleanly when token issuance fails', (
    tester,
  ) async {
    final launcher = _CapturingMeetingLauncher();
    final services = _buildLiveServices(failToken: true, launcher: launcher);

    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Yoga Live'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pranayama Morning Live'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Join Live Class'));
    await tester.pumpAndSettle();

    expect(launcher.joinCalls, 0);
    expect(find.textContaining('not configured right now'), findsOneWidget);
  });

  testWidgets('Recordings tab disables playback honestly for EXPIRED recordings', (
    tester,
  ) async {
    final services = _buildLiveServices();
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Yoga Live'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Recordings'));
    await tester.pumpAndSettle();
    expect(find.text('Expired Breathwork Replay'), findsOneWidget);

    await tester.tap(find.text('Expired Breathwork Replay'));
    await tester.pumpAndSettle();
    expect(find.text('Playback Unavailable'), findsOneWidget);
    final btn = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(btn.onPressed, isNull);
  });

  testWidgets('Instructor menu entry is hidden for CUSTOMER', (tester) async {
    await tester.pumpWidget(
      GvyaCustomerApp(services: _buildLiveServices(role: 'CUSTOMER')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Profile'));
    await tester.pumpAndSettle();
    expect(find.text('Instructor Online Classes'), findsNothing);
  });

  testWidgets('Instructor menu entry is visible for INSTRUCTOR', (tester) async {
    await tester.pumpWidget(
      GvyaCustomerApp(services: _buildLiveServices(role: 'INSTRUCTOR')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Profile'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Instructor Online Classes'));
    await tester.pumpAndSettle();
    expect(find.text('Instructor Online Classes'), findsOneWidget);
  });
}
