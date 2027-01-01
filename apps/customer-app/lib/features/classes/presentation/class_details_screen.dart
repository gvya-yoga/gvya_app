import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_icon_box.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import '../../bookings/presentation/booking_confirmation_screen.dart';
import '../../bookings/presentation/booking_details_screen.dart';

class ClassDetailsScreen extends StatefulWidget {
  const ClassDetailsScreen({
    super.key,
    required this.session,
    required this.store,
  });

  final ApiClassSession session;
  final CustomerSessionStore store;

  @override
  State<ClassDetailsScreen> createState() => _ClassDetailsScreenState();
}

class _ClassDetailsScreenState extends State<ClassDetailsScreen> {
  late ApiClassSession _session;

  @override
  void initState() {
    super.initState();
    _session = widget.session;
    _refreshLatest();
  }

  Future<void> _refreshLatest() async {
    try {
      final latest = await widget.store.fetchSessionDetails(_session.id);
      if (mounted) {
        setState(() => _session = latest);
      }
    } catch (_) {
      // Retain previously loaded session details on silent refresh failure.
    }
  }

  @override
  Widget build(BuildContext context) {
    final isOnline = _session.isOnline;
    final fillRatio = _session.capacity == 0
        ? 0.0
        : (_session.bookedCount / _session.capacity).clamp(0.0, 1.0);

    return ListenableBuilder(
      listenable: widget.store,
      builder: (_, _) {
        final existingBooking =
            widget.store.findUpcomingBookingForSession(_session.id);
        final weekly = widget.store.weeklySummary;

        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            title: Text(
              'Class Details',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
          ),
          body: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(
              GvyaSpacing.lg,
              GvyaSpacing.sm,
              GvyaSpacing.lg,
              GvyaSpacing.xl,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    GvyaStatusPill(
                      label: isOnline ? 'ONLINE CLASS' : 'OFFLINE STUDIO',
                      backgroundColor: isOnline
                          ? GvyaColors.primarySoft
                          : GvyaColors.surfaceCream,
                      borderColor: GvyaColors.border,
                      textColor: GvyaColors.primary,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.5,
                      leading: Icon(
                        isOnline ? Icons.videocam_rounded : Icons.spa_rounded,
                        size: 13,
                        color: GvyaColors.primary,
                      ),
                    ),
                    if (_session.category != null)
                      GvyaStatusPill(
                        label: _session.category!,
                        backgroundColor: GvyaColors.surface,
                        borderColor: GvyaColors.border,
                        textColor: GvyaColors.textSecondary,
                        fontSize: 11.5,
                      ),
                    GvyaStatusPill(
                      label: _session.level,
                      backgroundColor: GvyaColors.surface,
                      borderColor: GvyaColors.border,
                      textColor: GvyaColors.textSecondary,
                      fontSize: 11.5,
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Text(
                  _session.title,
                  style: GvyaTypography.serifDisplay(fontSize: 28),
                ),
                const SizedBox(height: 16),
                GvyaSurfaceCard(
                  hasShadow: true,
                  child: Column(
                    children: [
                      _MetaRow(
                        icon: Icons.calendar_today_outlined,
                        label: 'Date',
                        value: _session.localDateLabel,
                      ),
                      const Divider(height: 20),
                      _MetaRow(
                        icon: Icons.schedule_rounded,
                        label: 'Time & Duration',
                        value:
                            '${_session.localTimeLabel} • ${_session.durationMinutes} min',
                      ),
                      if (_session.locationLabel != null) ...[
                        const Divider(height: 20),
                        _MetaRow(
                          icon: Icons.location_on_outlined,
                          label: 'Location',
                          value: _session.locationLabel!,
                        ),
                      ],
                      const Divider(height: 20),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Icon(
                                Icons.groups_outlined,
                                size: 18,
                                color: GvyaColors.primary,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  'Available Capacity',
                                  style: GvyaTypography.sans(
                                    fontSize: 13.5,
                                    color: GvyaColors.textSecondary,
                                  ),
                                ),
                              ),
                              Text(
                                _session.isFull
                                    ? 'Class Full'
                                    : '${_session.remainingCapacity} of ${_session.capacity} spots',
                                style: GvyaTypography.sans(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  color: _session.isFull
                                      ? GvyaColors.liveStreamRed
                                      : GvyaColors.textPrimary,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(999),
                            child: LinearProgressIndicator(
                              value: fillRatio,
                              minHeight: 7,
                              backgroundColor: GvyaColors.surfaceMuted,
                              valueColor: AlwaysStoppedAnimation<Color>(
                                _session.isFull
                                    ? GvyaColors.liveStreamRed
                                    : GvyaColors.primary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                Text(
                  'About This Class',
                  style: GvyaTypography.serifTitle(fontSize: 20),
                ),
                const SizedBox(height: 8),
                Text(
                  _session.description ??
                      'A guided GVYA session focused on mindful breathing, steady alignment, and holistic practice.',
                  style: GvyaTypography.sans(
                    fontSize: 14.5,
                    color: GvyaColors.textSecondary,
                    height: 1.5,
                  ),
                ),
                const SizedBox(height: 20),
                Text(
                  'Instructor',
                  style: GvyaTypography.serifTitle(fontSize: 20),
                ),
                const SizedBox(height: 10),
                GvyaSurfaceCard(
                  color: GvyaColors.surfaceCream,
                  child: Row(
                    children: [
                      const GvyaIconBox(
                        icon: Icons.person_outline_rounded,
                        size: 46,
                        iconSize: 22,
                        backgroundColor: GvyaColors.surfaceBlush,
                        circular: true,
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Text(
                          _session.instructor.fullName,
                          style: GvyaTypography.sans(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                if (weekly != null) ...[
                  const SizedBox(height: 20),
                  GvyaSurfaceCard(
                    color: GvyaColors.surface,
                    borderColor: GvyaColors.border,
                    padding: const EdgeInsets.all(14),
                    child: Text(
                      'Academy week quota (${weekly.timezone}): ${weekly.used} / ${weekly.limit} sessions booked.',
                      style: GvyaTypography.sans(
                        fontSize: 13,
                        color: GvyaColors.textSecondary,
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
                onPressed: existingBooking != null
                    ? () {
                        Navigator.push(
                          context,
                          MaterialPageRoute<void>(
                            builder: (_) => BookingDetailsScreen(
                              bookingId: existingBooking.id,
                              store: widget.store,
                            ),
                          ),
                        );
                      }
                    : _session.isFull
                        ? null
                        : () {
                            Navigator.push(
                              context,
                              MaterialPageRoute<void>(
                                builder: (_) => BookingConfirmationScreen(
                                  session: _session,
                                  store: widget.store,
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
                child: Text(
                  existingBooking != null
                      ? 'View Booking'
                      : _session.isFull
                          ? 'Class Full'
                          : 'Continue to Booking',
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _MetaRow extends StatelessWidget {
  const _MetaRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 18, color: GvyaColors.primary),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            label,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
            ),
          ),
        ),
        const SizedBox(width: 10),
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
