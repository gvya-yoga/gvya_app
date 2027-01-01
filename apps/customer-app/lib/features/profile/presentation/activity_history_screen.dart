import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_surface_card.dart';

class ActivityHistoryScreen extends StatelessWidget {
  const ActivityHistoryScreen({
    super.key,
    required this.store,
  });

  final CustomerSessionStore store;

  @override
  Widget build(BuildContext context) {
    final dtFmt = DateFormat('dd MMM yyyy');
    return ListenableBuilder(
      listenable: store,
      builder: (_, _) {
        final bookings = store.bookings;
        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            title: Text(
              'Activity & Attendance',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
          ),
          body: RefreshIndicator(
            color: GvyaColors.primary,
            onRefresh: store.refreshBookingsAndSessions,
            child: bookings.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(GvyaSpacing.lg),
                    children: const [
                      SizedBox(height: 60),
                      GvyaEmptyStateCard(
                        icon: Icons.history_rounded,
                        title: 'No booking activity yet',
                        subtitle:
                            'Your booked and attended classes will appear here.',
                      ),
                    ],
                  )
                : ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(GvyaSpacing.lg),
                    itemCount: bookings.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 12),
                    itemBuilder: (_, index) {
                      final b = bookings[index];
                      return GvyaSurfaceCard(
                        hasShadow: true,
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Padding(
                              padding: EdgeInsets.only(top: 5),
                              child: Icon(
                                Icons.circle,
                                size: 9,
                                color: GvyaColors.primary,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    b.sessionTitle ?? 'Yoga Session',
                                    style: GvyaTypography.sans(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    'Status: ${b.status.replaceAll('_', ' ')}${b.attendanceStatus != null ? ' • Attendance: ${b.attendanceStatus}' : ''}',
                                    style: GvyaTypography.sans(
                                      fontSize: 13,
                                      color: GvyaColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              dtFmt.format(
                                (b.startsAtUtc ?? b.bookedAtUtc).toLocal(),
                              ),
                              style: GvyaTypography.sans(
                                fontSize: 12,
                                color: GvyaColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
          ),
        );
      },
    );
  }
}
