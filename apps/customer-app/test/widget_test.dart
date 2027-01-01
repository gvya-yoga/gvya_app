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

class FakeAuthGateway implements AuthGateway {
  FakeAuthGateway({bool initiallySignedIn = true})
      : _signedIn = initiallySignedIn;

  bool _signedIn;
  final StreamController<bool> _controller = StreamController<bool>.broadcast();

  @override
  Stream<bool> get authStateChanges => _controller.stream;

  @override
  bool get isSignedIn => _signedIn;

  @override
  String? get currentEmail => _signedIn ? 'member@gvya.example' : null;

  @override
  Future<String?> getIdToken({bool forceRefresh = false}) async =>
      _signedIn ? 'fake-valid-token' : null;

  @override
  Future<void> signInWithEmailAndPassword({
    required String email,
    required String password,
  }) async {
    _signedIn = true;
    _controller.add(true);
  }

  @override
  Future<void> registerWithEmailAndPassword({
    required String fullName,
    required String email,
    required String password,
  }) async {
    _signedIn = true;
    _controller.add(true);
  }

  @override
  Future<void> sendPasswordResetEmail(String email) async {}

  @override
  Future<void> signOut() async {
    _signedIn = false;
    _controller.add(false);
  }
}

class FakeLiveMeetingLauncher implements LiveMeetingLauncher {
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

AppServices buildFakeServices({
  bool initiallySignedIn = true,
  bool failBookingWeeklyLimit = false,
}) {
  final auth = FakeAuthGateway(initiallySignedIn: initiallySignedIn);
  final now = DateTime.now();
  final todayStartUtc =
      DateTime(now.year, now.month, now.day, 18, 0).toUtc();
  final todayEndUtc = todayStartUtc.add(const Duration(minutes: 60));

  final bookings = <Map<String, dynamic>>[];

  final httpClient = MockClient((request) async {
    final path = request.url.path;
    if (path.endsWith('/users/me') && request.method == 'GET') {
      return http.Response(
        jsonEncode({
          'id': 'u-1',
          'email': 'member@gvya.example',
          'emailVerified': true,
          'phone': '9345701911',
          'fullName': 'Kameshwar',
          'role': 'CUSTOMER',
          'status': 'ACTIVE',
          'preferredDisplayTimezone': 'Asia/Kolkata',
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
            'userId': 'u-1',
            'planId': 'plan-1',
            'status': 'ACTIVE',
            'validFromUtc':
                DateTime.now().toUtc().subtract(const Duration(days: 1)).toIso8601String(),
            'validToUtc':
                DateTime.now().toUtc().add(const Duration(days: 29)).toIso8601String(),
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
    if (path.endsWith('/classes/sessions') && request.method == 'GET') {
      return http.Response(
        jsonEncode({
          'items': [
            {
              'id': 'ses-1',
              'title': 'Evening Hatha Alignment',
              'description': 'Mindful breathing and posture work.',
              'category': 'Hatha Yoga',
              'level': 'BEGINNER',
              'mode': 'ONLINE',
              'instructor': {'id': 'inst-1', 'fullName': 'Acharya Vijay'},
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
    if (path.endsWith('/classes/sessions/ses-1')) {
      return http.Response(
        jsonEncode({
          'id': 'ses-1',
          'title': 'Evening Hatha Alignment',
          'description': 'Mindful breathing and posture work.',
          'category': 'Hatha Yoga',
          'level': 'BEGINNER',
          'mode': 'ONLINE',
          'instructor': {'id': 'inst-1', 'fullName': 'Acharya Vijay'},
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
      return http.Response(
        jsonEncode({
          'timezone': 'Asia/Kolkata',
          'weekStartDay': 'MONDAY',
          'weekStartUtc': todayStartUtc.toIso8601String(),
          'weekEndUtc':
              todayStartUtc.add(const Duration(days: 7)).toIso8601String(),
          'limit': 3,
          'used': bookings.where((b) => b['status'] == 'CONFIRMED').length,
          'remaining':
              3 - bookings.where((b) => b['status'] == 'CONFIRMED').length,
        }),
        200,
      );
    }
    if (path.endsWith('/bookings/me')) {
      return http.Response(jsonEncode(bookings), 200);
    }
    if (path.endsWith('/bookings') && request.method == 'POST') {
      expect(request.headers['Idempotency-Key'], isNotNull);
      if (failBookingWeeklyLimit) {
        return http.Response(
          jsonEncode({
            'error': {
              'code': 'BOOKING_WEEKLY_LIMIT_REACHED',
              'message':
                  'Maximum of 3 sessions per academy week has been reached.',
              'requestId': 'req-limit-1',
            },
          }),
          409,
        );
      }
      final created = {
        'id': 'booking-101',
        'sessionId': 'ses-1',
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
          'instructor': {'id': 'inst-1', 'fullName': 'Acharya Vijay'},
        },
      };
      bookings.add(created);
      return http.Response(jsonEncode(created), 201);
    }
    if (path.endsWith('/bookings/booking-101/cancel')) {
      bookings[0] = {...bookings[0], 'status': 'CANCELLED_BY_CUSTOMER'};
      return http.Response(jsonEncode(bookings[0]), 200);
    }
    if (path.endsWith('/live-classes/sessions') && request.method == 'GET') {
      return http.Response(
        jsonEncode({'jitsiConfigured': false, 'items': []}),
        200,
      );
    }
    if (path.endsWith('/recordings') && request.method == 'GET') {
      return http.Response(
        jsonEncode({'storageConfigured': false, 'items': []}),
        200,
      );
    }
    return http.Response('{}', 404);
  });

  final apiClient = ApiClient(
    baseUrl: 'http://localhost:3000/api/v1',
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
    meetingLauncher: FakeLiveMeetingLauncher(),
  );
}

void main() {
  testWidgets('signed-out user sees WelcomeScreen and can sign in', (
    tester,
  ) async {
    final services = buildFakeServices(initiallySignedIn: false);
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    expect(find.text('Sign In'), findsOneWidget);
    expect(find.text('Create Account'), findsOneWidget);
  });

  testWidgets('loads API data and executes booking + cancellation flow', (
    tester,
  ) async {
    final services = buildFakeServices();
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    expect(find.text('Kameshwar'), findsOneWidget);
    expect(find.text('12 Class Credits'), findsOneWidget);
    expect(find.text('Evening Hatha Alignment'), findsOneWidget);

    // Tap session -> Class Details -> Confirm Booking -> Success -> Details -> Cancel
    await tester.ensureVisible(find.text('Evening Hatha Alignment'));
    await tester.pumpAndSettle();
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
    expect(find.text('Cancel Booking'), findsOneWidget);

    await tester.tap(find.text('Cancel Booking'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Confirm Cancellation'));
    await tester.pumpAndSettle();
    expect(find.text('CANCELLED BY CUSTOMER'), findsOneWidget);
  });

  testWidgets('displays 409 weekly limit error clearly on booking failure', (
    tester,
  ) async {
    final services = buildFakeServices(failBookingWeeklyLimit: true);
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Evening Hatha Alignment'));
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

  testWidgets('navigates all 5 tabs cleanly with zero overflow at 360x780 and 412x915', (
    tester,
  ) async {
    for (final size in const [Size(360, 780), Size(412, 915)]) {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1.0;

      final services = buildFakeServices();
      await tester.pumpWidget(GvyaCustomerApp(services: services));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      for (final tab in ['Schedule', 'Yoga Live', 'Memberships', 'Profile']) {
        await tester.tap(find.text(tab));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      }
    }
    tester.view.resetPhysicalSize();
    tester.view.resetDevicePixelRatio();
  });

  testWidgets('AccountDeletionScreen honestly disables submission until backend exists', (
    tester,
  ) async {
    final services = buildFakeServices();
    await tester.pumpWidget(GvyaCustomerApp(services: services));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Profile'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Account Settings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Account Settings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete Account'));
    await tester.pumpAndSettle();

    expect(find.text('In-App Deletion Not Yet Available'), findsOneWidget);
    final button = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(button.onPressed, isNull);
  });
}
