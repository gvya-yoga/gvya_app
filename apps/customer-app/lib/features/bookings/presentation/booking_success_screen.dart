import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'booking_details_screen.dart';

class BookingSuccessScreen extends StatelessWidget {
  const BookingSuccessScreen({
    super.key,
    required this.booking,
    required this.session,
    required this.store,
  });

  final ApiBooking booking;
  final ApiClassSession session;
  final CustomerSessionStore store;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(GvyaSpacing.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              Center(
                child: Container(
                  width: 72,
                  height: 72,
                  decoration: const BoxDecoration(
                    color: GvyaColors.primarySoft,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.check_rounded,
                    size: 38,
                    color: GvyaColors.primary,
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Text(
                'Booking Confirmed',
                textAlign: TextAlign.center,
                style: GvyaTypography.serifDisplay(fontSize: 28),
              ),
              const SizedBox(height: 8),
              Text(
                'Confirmed by GVYA server • Status: ${booking.status}',
                textAlign: TextAlign.center,
                style: GvyaTypography.sans(
                  fontSize: 13.5,
                  color: GvyaColors.textSecondary,
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 24),
              GvyaSurfaceCard(
                hasShadow: true,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      session.title,
                      style: GvyaTypography.serifTitle(fontSize: 19),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${session.localDateLabel} • ${session.localTimeLabel}',
                      style: GvyaTypography.sans(
                        fontSize: 14,
                        color: GvyaColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      session.instructor.fullName,
                      style: GvyaTypography.sans(
                        fontSize: 13.5,
                        color: GvyaColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              const Spacer(),
              FilledButton(
                onPressed: () {
                  Navigator.pushReplacement(
                    context,
                    MaterialPageRoute<void>(
                      builder: (_) => BookingDetailsScreen(
                        bookingId: booking.id,
                        store: store,
                      ),
                    ),
                  );
                },
                style: FilledButton.styleFrom(
                  backgroundColor: GvyaColors.primary,
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: const RoundedRectangleBorder(
                    borderRadius: GvyaRadii.buttonRadius,
                  ),
                ),
                child: const Text('View Booking Details'),
              ),
              const SizedBox(height: 10),
              OutlinedButton(
                onPressed: () => Navigator.pop(context),
                style: OutlinedButton.styleFrom(
                  foregroundColor: GvyaColors.primary,
                  side: const BorderSide(color: GvyaColors.primary),
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: const RoundedRectangleBorder(
                    borderRadius: GvyaRadii.buttonRadius,
                  ),
                ),
                child: const Text('Back to Schedule'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
