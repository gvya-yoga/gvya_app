import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'booking_success_screen.dart';

class BookingConfirmationScreen extends StatefulWidget {
  const BookingConfirmationScreen({
    super.key,
    required this.session,
    required this.store,
  });

  final ApiClassSession session;
  final CustomerSessionStore store;

  @override
  State<BookingConfirmationScreen> createState() =>
      _BookingConfirmationScreenState();
}

class _BookingConfirmationScreenState extends State<BookingConfirmationScreen> {
  String? _errorMessage;

  Future<void> _confirmBooking() async {
    setState(() => _errorMessage = null);
    try {
      final booking = await widget.store.createBooking(widget.session.id);
      if (!mounted) return;
      Navigator.pushReplacement(
        context,
        MaterialPageRoute<void>(
          builder: (_) => BookingSuccessScreen(
            booking: booking,
            session: widget.session,
            store: widget.store,
          ),
        ),
      );
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _errorMessage = e.message);
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _errorMessage = 'Unable to confirm booking. Please try again.',
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.session;

    return ListenableBuilder(
      listenable: widget.store,
      builder: (_, _) {
        final weekly = widget.store.weeklySummary;
        final isBusy = widget.store.isBookingInFlight;

        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            title: Text(
              'Confirm Booking',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
          ),
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(GvyaSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Review Session',
                  style: GvyaTypography.serifDisplay(fontSize: 26),
                ),
                const SizedBox(height: 16),
                GvyaSurfaceCard(
                  hasShadow: true,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        session.title,
                        style: GvyaTypography.serifTitle(fontSize: 20),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        '${session.localDateLabel} • ${session.localTimeLabel} (${session.durationMinutes} min)',
                        style: GvyaTypography.sans(
                          fontSize: 14,
                          color: GvyaColors.textSecondary,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${session.instructor.fullName} • ${session.isOnline ? 'Online Live Stream' : session.locationLabel ?? 'Studio Session'}',
                        style: GvyaTypography.sans(
                          fontSize: 14,
                          color: GvyaColors.textSecondary,
                        ),
                      ),
                      if (weekly != null) ...[
                        const Divider(height: 24),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Academy Weekly Quota',
                                style: GvyaTypography.sans(
                                  fontSize: 13.5,
                                  color: GvyaColors.textSecondary,
                                ),
                              ),
                            ),
                            Text(
                              '${weekly.used} / ${weekly.limit} used',
                              style: GvyaTypography.sans(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                GvyaSurfaceCard(
                  color: GvyaColors.surfaceCream,
                  borderColor: GvyaColors.border,
                  child: Text(
                    'Booking eligibility, membership validity, remaining capacity, and the 3-sessions-per-week limit are verified transactionally by the GVYA server using a unique Idempotency-Key.',
                    style: GvyaTypography.sans(
                      fontSize: 12.5,
                      color: GvyaColors.textSecondary,
                      height: 1.45,
                    ),
                  ),
                ),
                if (_errorMessage != null) ...[
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFBE9E9),
                      borderRadius: GvyaRadii.cardRadius,
                      border: Border.all(
                        color: GvyaColors.liveStreamRed.withValues(alpha: 0.35),
                      ),
                    ),
                    child: Text(
                      _errorMessage!,
                      style: GvyaTypography.sans(
                        fontSize: 13.5,
                        color: GvyaColors.liveStreamRed,
                        height: 1.4,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          bottomNavigationBar: Container(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
            decoration: const BoxDecoration(
              color: GvyaColors.surface,
              border: Border(top: BorderSide(color: GvyaColors.border)),
            ),
            child: SafeArea(
              top: false,
              child: FilledButton(
                onPressed: isBusy ? null : _confirmBooking,
                style: FilledButton.styleFrom(
                  backgroundColor: GvyaColors.primary,
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: const RoundedRectangleBorder(
                    borderRadius: GvyaRadii.buttonRadius,
                  ),
                ),
                child: isBusy
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('Confirm Booking'),
              ),
            ),
          ),
        );
      },
    );
  }
}
