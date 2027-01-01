import 'package:flutter_test/flutter_test.dart';
import 'package:gvya_customer_app/core/models/api_models.dart';

void main() {
  test('ApiUserProfile deserializes role, status, and initial', () {
    final profile = ApiUserProfile.fromJson({
      'id': 'u-1',
      'email': 'member@gvya.example',
      'emailVerified': true,
      'phone': '9345701911',
      'fullName': '  Ananya Rao ',
      'role': 'CUSTOMER',
      'status': 'ACTIVE',
      'preferredDisplayTimezone': 'Asia/Kolkata',
    });
    expect(profile.initial, 'A');
    expect(profile.role, 'CUSTOMER');
    expect(profile.preferredDisplayTimezone, 'Asia/Kolkata');
  });

  test('ApiMembershipPlan formats integer minor units safely', () {
    final inrPlan = ApiMembershipPlan.fromJson({
      'id': 'p-1',
      'code': 'MONTHLY',
      'name': 'Monthly Pass',
      'durationDays': 30,
      'totalCredits': 12,
      'priceMinor': 249900,
      'currency': 'INR',
      'isActive': true,
    });
    expect(inrPlan.formattedPrice, '₹2499');
    expect(inrPlan.creditsLabel, '12 credits');

    final unlimited = ApiMembershipPlan.fromJson({
      'id': 'p-2',
      'code': 'UNLIMITED',
      'name': 'Unlimited',
      'durationDays': 30,
      'totalCredits': null,
      'priceMinor': 399950,
      'currency': 'INR',
      'isActive': true,
    });
    expect(unlimited.formattedPrice, '₹3999.50');
    expect(unlimited.creditsLabel, 'Unlimited (3/week cap)');
  });

  test('ApiClassSession computes duration and booking state', () {
    final session = ApiClassSession.fromJson({
      'id': 's-1',
      'title': 'Hatha Alignment',
      'level': 'BEGINNER',
      'mode': 'OFFLINE',
      'instructor': {'id': 'i-1', 'fullName': 'Acharya Vijay'},
      'startsAtUtc': '2026-12-31T01:30:00.000Z',
      'endsAtUtc': '2026-12-31T02:30:00.000Z',
      'capacity': 10,
      'bookedCount': 10,
      'remainingCapacity': 0,
      'status': 'PUBLISHED',
      'viewerBooking': {'id': 'b-1', 'status': 'CONFIRMED'},
    });
    expect(session.isOnline, false);
    expect(session.isFull, true);
    expect(session.isBookedByViewer, true);
    expect(session.durationMinutes, 60);
  });

  test('ApiBooking parses upcoming/completed/cancelled flags', () {
    final booking = ApiBooking.fromJson({
      'id': 'b-1',
      'sessionId': 's-1',
      'userMembershipId': 'm-1',
      'status': 'CANCELLED_BY_ACADEMY',
      'academyWeekStartUtc': '2026-12-27T18:30:00.000Z',
      'bookedAtUtc': '2026-12-28T05:00:00.000Z',
      'isCountedTowardWeeklyLimit': false,
    });
    expect(booking.isCancelled, true);
    expect(booking.isUpcoming, false);
    expect(booking.isCountedTowardWeeklyLimit, false);
  });
}
