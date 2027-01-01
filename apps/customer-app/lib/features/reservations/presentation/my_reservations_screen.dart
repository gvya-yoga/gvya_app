import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../core/models/api_models.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import '../../bookings/presentation/booking_details_screen.dart';

class MyReservationsScreen extends StatelessWidget {
  const MyReservationsScreen({
    super.key,
    required this.store,
    required this.onBrowseSchedule,
  });

  final CustomerSessionStore store;
  final VoidCallback onBrowseSchedule;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        backgroundColor: GvyaColors.background,
        appBar: AppBar(
          backgroundColor: GvyaColors.surface,
          title: Text(
            'My Reservations',
            style: GvyaTypography.serifTitle(fontSize: 22),
          ),
          bottom: TabBar(
            labelColor: GvyaColors.primary,
            unselectedLabelColor: GvyaColors.textMuted,
            indicatorColor: GvyaColors.primary,
            labelStyle: GvyaTypography.sans(
              fontSize: 13.5,
              fontWeight: FontWeight.w600,
            ),
            tabs: const [
              Tab(text: 'Upcoming'),
              Tab(text: 'Completed'),
              Tab(text: 'Cancelled'),
            ],
          ),
        ),
        body: ListenableBuilder(
          listenable: store,
          builder: (context, _) {
            final upcoming = store.bookings.where((b) => b.isUpcoming).toList();
            final completed =
                store.bookings.where((b) => b.isCompleted).toList();
            final cancelled =
                store.bookings.where((b) => b.isCancelled).toList();

            return TabBarView(
              children: [
                _BookingsTabList(
                  bookings: upcoming,
                  store: store,
                  emptyTitle: 'No upcoming reservations',
                  emptySubtitle:
                      'Book a live or studio session from the schedule.',
                  actionLabel: 'Browse Schedule',
                  onAction: () {
                    Navigator.pop(context);
                    onBrowseSchedule();
                  },
                ),
                _BookingsTabList(
                  bookings: completed,
                  store: store,
                  emptyTitle: 'No completed sessions yet',
                  emptySubtitle:
                      'Attended sessions will appear here after your class.',
                ),
                _BookingsTabList(
                  bookings: cancelled,
                  store: store,
                  emptyTitle: 'No cancelled reservations',
                  emptySubtitle:
                      'Cancelled bookings remain listed here for reference.',
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _BookingsTabList extends StatelessWidget {
  const _BookingsTabList({
    required this.bookings,
    required this.store,
    required this.emptyTitle,
    required this.emptySubtitle,
    this.actionLabel,
    this.onAction,
  });

  final List<ApiBooking> bookings;
  final CustomerSessionStore store;
  final String emptyTitle;
  final String emptySubtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    if (bookings.isEmpty) {
      return Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(GvyaSpacing.lg),
          child: GvyaEmptyStateCard(
            icon: Icons.bookmark_border_rounded,
            title: emptyTitle,
            subtitle: emptySubtitle,
            actionLabel: actionLabel,
            onAction: onAction,
          ),
        ),
      );
    }

    final dtFmt = DateFormat('EEE, dd MMM • hh:mm a');
    return RefreshIndicator(
      color: GvyaColors.primary,
      onRefresh: store.refreshBookingsAndSessions,
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(GvyaSpacing.lg),
        itemCount: bookings.length,
        separatorBuilder: (_, _) => const SizedBox(height: 12),
        itemBuilder: (context, index) {
          final booking = bookings[index];
          return GvyaSurfaceCard(
            hasShadow: true,
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute<void>(
                  builder: (_) => BookingDetailsScreen(
                    bookingId: booking.id,
                    store: store,
                  ),
                ),
              );
            },
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        booking.startsAtUtc != null
                            ? dtFmt.format(booking.startsAtUtc!.toLocal())
                            : dtFmt.format(booking.bookedAtUtc.toLocal()),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GvyaTypography.sans(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: GvyaColors.primary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    GvyaStatusPill(
                      label: booking.status.replaceAll('_', ' '),
                      backgroundColor: GvyaColors.surfaceCream,
                      textColor: GvyaColors.textSecondary,
                      fontSize: 10,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  booking.sessionTitle ?? 'Yoga Session',
                  style: GvyaTypography.serifTitle(fontSize: 18),
                ),
                if (booking.instructorName != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    '${booking.instructorName} • ${booking.sessionMode ?? 'ONLINE'}',
                    style: GvyaTypography.sans(
                      fontSize: 13.5,
                      color: GvyaColors.textSecondary,
                    ),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}
