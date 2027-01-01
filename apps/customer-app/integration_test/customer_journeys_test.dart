import 'dart:async';
import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gvya_customer_app/app.dart';
import 'package:gvya_customer_app/core/models/api_models.dart';
import 'package:gvya_customer_app/core/network/api_client.dart';
import 'package:gvya_customer_app/core/repositories/api_repositories.dart';
import 'package:gvya_customer_app/core/repositories/auth_service.dart';
import 'package:gvya_customer_app/core/services/app_services.dart';
import 'package:gvya_customer_app/core/services/live_meeting_launcher.dart';
import 'package:gvya_customer_app/firebase_options.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:integration_test/integration_test.dart';

/// Deterministic in-app AuthGateway for automated UI journey verification
/// (never uses production customer credentials).
class _TestAuthGateway implements AuthGateway {
  _TestAuthGateway({bool initiallySignedIn = true})
      : _signedIn = initiallySignedIn;

  bool _signedIn;
  final StreamController<bool> _stream = StreamController<bool>.broadcast();

  @override
  Stream<bool> get authStateChanges => _stream.stream;

  @override
  bool get isSignedIn => _signedIn;

  @override
  String? get currentEmail => _signedIn ? 'device-test@example.invalid' : null;

  @override
  Future<String?> getIdToken({bool forceRefresh = false}) async =>
      _signedIn ? 'integration-test-token' : null;

  @override
  Future<void> signInWithEmailAndPassword({
    required String email,
    required String password,
  }) async {
    _signedIn = true;
    _stream.add(true);
  }

  @override
  Future<void> registerWithEmailAndPassword({
    required String fullName,
    required String email,
    required String password,
  }) async {
    _signedIn = true;
    _stream.add(true);
  }

  @override
  Future<void> sendPasswordResetEmail(String email) async {}

  @override
  Future<void> signOut() async {
    _signedIn = false;
    _stream.add(false);
  }
}

class _FakeMeetingLauncher implements LiveMeetingLauncher {
  @override
  Future<LiveMeetingResult> joinMeeting({
    required ApiLiveJoinCredentials credentials,
    String? userEmail,
    VoidCallback? onConferenceJoined,
    void Function(Object? error)? onConferenceTerminated,
    VoidCallback? onReadyToClose,
  }) async {
    onConferenceJoined?.call();
    return const LiveMeetingResult(outcome: LiveMeetingLaunchOutcome.joined);
  }

  @override
  Future<void> hangUp() async {}
}

AppServices _buildJourneyServices({
  bool initiallySignedIn = true,
  bool failWeeklyLimit = false,
}) {
  final auth = _TestAuthGateway(initiallySignedIn: initiallySignedIn);
  final now = DateTime.now();
  final todayStartUtc =
      DateTime(now.year, now.month, now.day, 18, 0).toUtc();
  final todayEndUtc = todayStartUtc.add(const Duration(minutes: 60));

  String fullName = 'Test Member';
  final bookings = <Map<String, dynamic>>[];

  final httpClient = MockClient((request) async {
    final path = request.url.path;
    if (path.endsWith('/users/me') && request.method == 'GET') {
      return http.Response(
        jsonEncode({
          'id': 'u-int-1',
          'email': 'device-test@example.invalid',
          'emailVerified': true,
          'phone': '9000000001',
          'fullName': fullName,
          'role': 'CUSTOMER',
          'status': 'ACTIVE',
          'preferredDisplayTimezone': 'Asia/Kolkata',
        }),
        200,
      );
    }
    if (path.endsWith('/users/me') && request.method == 'PATCH') {
      final body = jsonDecode(request.body) as Map<String, dynamic>;
      fullName = (body['fullName'] as String?) ?? fullName;
      return http.Response(
        jsonEncode({
          'id': 'u-int-1',
          'email': 'device-test@example.invalid',
          'emailVerified': true,
          'phone': (body['phone'] as String?) ?? '9000000001',
          'fullName': fullName,
          'role': 'CUSTOMER',
          'status': 'ACTIVE',
          'preferredDisplayTimezone':
              (body['preferredDisplayTimezone'] as String?) ?? 'Asia/Kolkata',
        }),
        200,
      );
    }
    if (path.endsWith('/academy/config')) {
      return http.Response(
        jsonEncode({
          'academyName': 'Guinness Vijay Yoga Academy',
          'timezone': 'Asia/Kolkata',
          'weekStartDay': 'MONDAY',
          'maxBookingsPerWeek': 3,
        }),
        200,
      );
    }
    if (path.endsWith('/membership-plans')) {
      return http.Response(
        jsonEncode([
          {
            'id': 'plan-1',
            'code': 'MONTHLY',
            'name': 'Monthly Sadhana Pass',
            'description': 'Up to 3 sessions per academy week',
            'durationDays': 30,
            'totalCredits': 12,
            'priceMinor': 249900,
            'currency': 'INR',
            'isActive': true,
          },
        ]),
        200,
      );
    }
    if (path.endsWith('/memberships/me')) {
      return http.Response(
        jsonEncode([
          {
            'id': 'mem-1',
            'userId': 'u-int-1',
            'planId': 'plan-1',
            'status': 'ACTIVE',
            'validFromUtc': DateTime.now()
                .toUtc()
                .subtract(const Duration(days: 1))
                .toIso8601String(),
            'validToUtc': DateTime.now()
                .toUtc()
                .add(const Duration(days: 29))
                .toIso8601String(),
            'plan': {
              'id': 'plan-1',
              'code': 'MONTHLY',
              'name': 'Monthly Sadhana Pass',
              'durationDays': 30,
              'totalCredits': 12,
              'priceMinor': 249900,
              'currency': 'INR',
              'isActive': true,
            },
            'creditBalance': 12 - bookings.length,
          },
        ]),
        200,
      );
    }
    if (path.endsWith('/memberships/me/mem-1/credits')) {
      return http.Response(
        jsonEncode([
          {
            'id': 'led-1',
            'delta': 12,
            'reason': 'PLAN_GRANT',
            'createdAtUtc': DateTime.now().toUtc().toIso8601String(),
          },
        ]),
        200,
      );
    }
    if (path.endsWith('/classes/sessions') && request.method == 'GET') {
      return http.Response(
        jsonEncode({
          'items': [
            {
              'id': 'ses-int-1',
              'title': 'Evening Hatha Alignment',
              'description': 'Mindful alignment and breathing.',
              'category': 'Hatha Yoga',
              'level': 'BEGINNER',
              'mode': 'ONLINE',
              'instructor': {'id': 'i-1', 'fullName': 'Acharya Vijay'},
              'startsAtUtc': todayStartUtc.toIso8601String(),
              'endsAtUtc': todayEndUtc.toIso8601String(),
              'capacity': 15,
              'bookedCount': bookings.length,
              'remainingCapacity': 15 - bookings.length,
              'status': 'PUBLISHED',
            },
          ],
          'pagination': {'page': 1, 'limit': 50, 'total': 1},
        }),
        200,
      );
    }
    if (path.endsWith('/classes/sessions/ses-int-1')) {
      return http.Response(
        jsonEncode({
          'id': 'ses-int-1',
          'title': 'Evening Hatha Alignment',
          'description': 'Mindful alignment and breathing.',
          'category': 'Hatha Yoga',
          'level': 'BEGINNER',
          'mode': 'ONLINE',
          'instructor': {'id': 'i-1', 'fullName': 'Acharya Vijay'},
          'startsAtUtc': todayStartUtc.toIso8601String(),
          'endsAtUtc': todayEndUtc.toIso8601String(),
          'capacity': 15,
          'bookedCount': bookings.length,
          'remainingCapacity': 15 - bookings.length,
          'status': 'PUBLISHED',
          'viewerBooking': null,
        }),
        200,
      );
    }
    if (path.endsWith('/bookings/me/weekly-summary')) {
      final used = bookings.where((b) => b['status'] == 'CONFIRMED').length;
      return http.Response(
        jsonEncode({
          'timezone': 'Asia/Kolkata',
          'weekStartDay': 'MONDAY',
          'weekStartUtc': todayStartUtc.toIso8601String(),
          'weekEndUtc':
              todayStartUtc.add(const Duration(days: 7)).toIso8601String(),
          'limit': 3,
          'used': used,
          'remaining': 3 - used,
        }),
        200,
      );
    }
    if (path.endsWith('/bookings/me')) {
      return http.Response(jsonEncode(bookings), 200);
    }
    if (path.endsWith('/bookings') && request.method == 'POST') {
      expect(request.headers['Idempotency-Key'], isNotNull);
      if (failWeeklyLimit) {
        return http.Response(
          jsonEncode({
            'error': {
              'code': 'BOOKING_WEEKLY_LIMIT_REACHED',
              'message':
                  'Maximum of 3 sessions per academy week has been reached.',
            },
          }),
          409,
        );
      }
      final created = {
        'id': 'booking-int-1',
        'sessionId': 'ses-int-1',
        'userMembershipId': 'mem-1',
        'status': 'CONFIRMED',
        'academyWeekStartUtc': todayStartUtc.toIso8601String(),
        'bookedAtUtc': DateTime.now().toUtc().toIso8601String(),
        'isCountedTowardWeeklyLimit': true,
        'session': {
          'startsAtUtc': todayStartUtc.toIso8601String(),
          'endsAtUtc': todayEndUtc.toIso8601String(),
          'mode': 'ONLINE',
          'template': {'title': 'Evening Hatha Alignment', 'level': 'BEGINNER'},
          'instructor': {'id': 'i-1', 'fullName': 'Acharya Vijay'},
        },
      };
      bookings.add(created);
      return http.Response(jsonEncode(created), 201);
    }
    if (path.endsWith('/bookings/booking-int-1/cancel')) {
      bookings[0] = {...bookings[0], 'status': 'CANCELLED_BY_CUSTOMER'};
      return http.Response(jsonEncode(bookings[0]), 200);
    }
    if (path.endsWith('/live-classes/sessions') && request.method == 'GET') {
      return http.Response(
        jsonEncode({
          'jitsiConfigured': false,
          'items': [
            {
              'sessionId': 'ses-int-1',
              'title': 'Evening Hatha Alignment',
              'description': 'Mindful alignment and breathing.',
              'category': 'Hatha Yoga',
              'level': 'BEGINNER',
              'instructor': {'id': 'i-1', 'fullName': 'Acharya Vijay'},
              'startsAtUtc': todayStartUtc.toIso8601String(),
              'endsAtUtc': todayEndUtc.toIso8601String(),
              'capacity': 15,
              'bookedCount': bookings.length,
              'remainingCapacity': 15 - bookings.length,
              'sessionStatus': 'PUBLISHED',
              'liveRoomStatus': 'SCHEDULED',
              'isLiveNow': false,
              'recordingEnabled': false,
              'readyRecordingCount': 0,
              'viewerBooking': null,
              'hasValidMembership': true,
              'joinWindow': {
                'joinOpensAtUtc': todayStartUtc
                    .subtract(const Duration(minutes: 15))
                    .toIso8601String(),
                'joinClosesAtUtc': todayEndUtc
                    .add(const Duration(minutes: 30))
                    .toIso8601String(),
                'isJoinWindowOpen': false,
                'openMinutesBefore': 15,
                'closeMinutesAfter': 30,
              },
              'canJoin': false,
              'ineligibilityReason':
                  'Book this class first to unlock live room access.',
            },
          ],
        }),
        200,
      );
    }
    if (path.endsWith('/live-classes/sessions/ses-int-1')) {
      return http.Response(
        jsonEncode({
          'sessionId': 'ses-int-1',
          'title': 'Evening Hatha Alignment',
          'description': 'Mindful alignment and breathing.',
          'category': 'Hatha Yoga',
          'level': 'BEGINNER',
          'instructor': {'id': 'i-1', 'fullName': 'Acharya Vijay'},
          'startsAtUtc': todayStartUtc.toIso8601String(),
          'endsAtUtc': todayEndUtc.toIso8601String(),
          'capacity': 15,
          'bookedCount': bookings.length,
          'remainingCapacity': 15 - bookings.length,
          'sessionStatus': 'PUBLISHED',
          'liveRoomStatus': 'SCHEDULED',
          'isLiveNow': false,
          'jitsiConfigured': false,
          'recordingEnabled': false,
          'readyRecordingCount': 0,
          'viewerBooking': null,
          'hasValidMembership': true,
          'joinWindow': {
            'joinOpensAtUtc': todayStartUtc
                .subtract(const Duration(minutes: 15))
                .toIso8601String(),
            'joinClosesAtUtc': todayEndUtc
                .add(const Duration(minutes: 30))
                .toIso8601String(),
            'isJoinWindowOpen': false,
            'openMinutesBefore': 15,
            'closeMinutesAfter': 30,
          },
          'canJoin': false,
          'ineligibilityReason':
              'Book this class first to unlock live room access.',
        }),
        200,
      );
    }
    if (path.endsWith('/recordings')) {
      return http.Response(
        jsonEncode({'storageConfigured': false, 'items': []}),
        200,
      );
    }
    return http.Response('{}', 404);
  });

  final apiClient = ApiClient(
    baseUrl: 'http://127.0.0.1:3000/api/v1',
    tokenProvider: ({bool forceRefresh = false}) =>
        auth.getIdToken(forceRefresh: forceRefresh),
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
    meetingLauncher: _FakeMeetingLauncher(),
  );
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('Firebase initializes for gvya-studio-prod on physical device', (
    tester,
  ) async {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp(
        options: DefaultFirebaseOptions.currentPlatform,
      );
    }
    expect(Firebase.apps.first.options.projectId, 'gvya-studio-prod');
  });

  testWidgets(
    'Real NestJS backend reachable over adb reverse and rejects unauthenticated /users/me',
    (tester) async {
      final live = await http
          .get(Uri.parse('http://127.0.0.1:3000/api/v1/health/live'))
          .timeout(const Duration(seconds: 8));
      expect(live.statusCode, 200);

      final ready = await http
          .get(Uri.parse('http://127.0.0.1:3000/api/v1/health/ready'))
          .timeout(const Duration(seconds: 8));
      expect(ready.statusCode, 200);
      final readyJson = jsonDecode(ready.body) as Map<String, dynamic>;
      expect(readyJson['status'], 'ready');
      expect((readyJson['checks'] as Map<String, dynamic>)['postgres'], 'up');
      expect((readyJson['checks'] as Map<String, dynamic>)['redis'], 'up');

      final unauth = await http
          .get(Uri.parse('http://127.0.0.1:3000/api/v1/users/me'))
          .timeout(const Duration(seconds: 8));
      expect(unauth.statusCode, 401);

      final providerStatusUnauth = await http
          .get(
            Uri.parse(
              'http://127.0.0.1:3000/api/v1/live-classes/provider-status',
            ),
          )
          .timeout(const Duration(seconds: 8));
      expect(providerStatusUnauth.statusCode, 401);
    },
  );

  testWidgets('Full customer journey on device: Home -> Schedule -> Book -> Cancel -> Profile -> Logout', (
    tester,
  ) async {
    final services = _buildJourneyServices();
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    // Home loaded
    expect(find.text('Test Member'), findsOneWidget);
    expect(find.text('12 Class Credits'), findsOneWidget);

    // Schedule tab + week arrows + mode toggle + Reset
    await tester.tap(find.text('Schedule'));
    await tester.pumpAndSettle();
    expect(find.text('Daily Class Schedule'), findsOneWidget);
    await tester.tap(find.byTooltip('Next week'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reset'));
    await tester.pumpAndSettle();

    // Class Details -> Confirm Booking -> Success -> Details -> Cancel
    await tester.tap(find.text('Evening Hatha Alignment'));
    await tester.pumpAndSettle();
    expect(find.text('Continue to Booking'), findsOneWidget);

    await tester.tap(find.text('Continue to Booking'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm Booking'));
    await tester.pumpAndSettle();
    expect(find.text('Booking Confirmed'), findsOneWidget);

    await tester.tap(find.text('View Booking Details'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel Booking'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Confirm Cancellation'));
    await tester.pumpAndSettle();
    expect(find.text('CANCELLED BY CUSTOMER'), findsOneWidget);

    // Return to main shell and check Profile edit + Sign Out
    Navigator.of(tester.element(find.text('Booking Details'))).popUntil(
      (route) => route.isFirst,
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Profile'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Edit personal information'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Full Name'),
      'Updated Member',
    );
    await tester.tap(find.text('Save Changes'));
    await tester.pumpAndSettle();
    expect(find.text('Updated Member'), findsOneWidget);

    await tester.ensureVisible(find.text('Account Settings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Account Settings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign Out'));
    await tester.pumpAndSettle();
    expect(find.text('Sign In'), findsOneWidget);
  });

  testWidgets('Handles 409 weekly booking limit error cleanly on device', (
    tester,
  ) async {
    final services = _buildJourneyServices(failWeeklyLimit: true);
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Schedule'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Evening Hatha Alignment'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Continue to Booking'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm Booking'));
    await tester.pumpAndSettle();

    expect(
      find.text('Maximum of 3 sessions per academy week has been reached.'),
      findsOneWidget,
    );
  });

  testWidgets('Yoga Live & Recordings tabs render cleanly on physical device', (
    tester,
  ) async {
    final services = _buildJourneyServices();
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Yoga Live'));
    await tester.pumpAndSettle();
    expect(find.text('Evening Hatha Alignment'), findsOneWidget);

    await tester.tap(find.text('Evening Hatha Alignment'));
    await tester.pumpAndSettle();
    expect(find.text('View Class & Book'), findsOneWidget);

    Navigator.of(tester.element(find.text('Live Session'))).pop();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Recordings'));
    await tester.pumpAndSettle();
    expect(find.text('No recordings available'), findsOneWidget);
  });
}
