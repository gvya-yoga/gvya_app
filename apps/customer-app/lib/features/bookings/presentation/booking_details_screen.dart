import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'booking_cancellation_screen.dart';

class BookingDetailsScreen extends StatelessWidget {
  const BookingDetailsScreen({
    super.key,
    required this.bookingId,
    required this.store,
  });

  final String bookingId;
  final CustomerSessionStore store;

  @override
  Widget build(BuildContext context) {
    final dtFmt = DateFormat('EEE, dd MMM yyyy • hh:mm a');

    return ListenableBuilder(
      listenable: store,
      builder: (_, _) {
        final matches = store.bookings.where((b) => b.id == bookingId).toList();
        if (matches.isEmpty) {
          return Scaffold(
            backgroundColor: GvyaColors.background,
            appBar: AppBar(title: const Text('Booking Details')),
            body: const Center(child: Text('Booking not found.')),
          );
        }

        final booking = matches.first;
        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            title: Text(
              'Booking Details',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
          ),
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(GvyaSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                GvyaSurfaceCard(
                  hasShadow: true,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      GvyaStatusPill(
                        label: booking.status.replaceAll('_', ' '),
                        backgroundColor: booking.isCancelled
                            ? GvyaColors.surfaceMuted
                            : GvyaColors.primarySoft,
                        textColor: booking.isCancelled
                            ? GvyaColors.textSecondary
                            : GvyaColors.primary,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.5,
                      ),
                      const SizedBox(height: 14),
                      Text(
                        booking.sessionTitle ?? 'Yoga Session',
                        style: GvyaTypography.serifTitle(fontSize: 22),
                      ),
                      if (booking.startsAtUtc != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          dtFmt.format(booking.startsAtUtc!.toLocal()),
                          style: GvyaTypography.sans(
                            fontSize: 14,
                            color: GvyaColors.textSecondary,
                          ),
                        ),
                      ],
                      const Divider(height: 24),
                      _DetailLine(label: 'Booking ID', value: booking.id.substring(0, 8)),
                      if (booking.instructorName != null) ...[
                        const SizedBox(height: 10),
                        _DetailLine(
                          label: 'Instructor',
                          value: booking.instructorName!,
                        ),
                      ],
                      const SizedBox(height: 10),
                      _DetailLine(
                        label: 'Booked At',
                        value: dtFmt.format(booking.bookedAtUtc.toLocal()),
                      ),
                      const SizedBox(height: 10),
                      _DetailLine(
                        label: 'Counts Toward Weekly Limit',
                        value: booking.isCountedTowardWeeklyLimit ? 'Yes' : 'No',
                      ),
                      if (booking.cancellationReason != null) ...[
                        const SizedBox(height: 10),
                        _DetailLine(
                          label: 'Cancellation Reason',
                          value: booking.cancellationReason!,
                        ),
                      ],
                    ],
                  ),
                ),
                if (booking.isUpcoming) ...[
                  const SizedBox(height: 20),
                  OutlinedButton(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute<void>(
                          builder: (_) => BookingCancellationScreen(
                            booking: booking,
                            store: store,
                          ),
                        ),
                      );
                    },
                    style: OutlinedButton.styleFrom(
                      foregroundColor: GvyaColors.liveStreamRed,
                      side: const BorderSide(color: GvyaColors.liveStreamRed),
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: const RoundedRectangleBorder(
                        borderRadius: GvyaRadii.buttonRadius,
                      ),
                    ),
                    child: const Text('Cancel Booking'),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}

class _DetailLine extends StatelessWidget {
  const _DetailLine({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Text(
            label,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
            ),
          ),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.right,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              fontWeight: FontWeight.w600,
              color: GvyaColors.textPrimary,
            ),
          ),
        ),
      ],
    );
  }
}
