import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_icon_box.dart';
import '../../../core/widgets/gvya_section_header.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({
    super.key,
    required this.profile,
    required this.academyConfig,
    required this.activeMembership,
    required this.weeklySummary,
    required this.todaysSessions,
    required this.isLoading,
    required this.errorMessage,
    required this.onRefresh,
    required this.onOpenProfile,
    required this.onExplorePasses,
    required this.onOpenLiveStreams,
    required this.onOpenStudioSessions,
    required this.onOpenFullCalendar,
    required this.onOpenSession,
  });

  final ApiUserProfile? profile;
  final ApiAcademyConfig? academyConfig;
  final ApiUserMembership? activeMembership;
  final ApiWeeklySummary? weeklySummary;
  final List<ApiClassSession> todaysSessions;
  final bool isLoading;
  final String? errorMessage;
  final Future<void> Function() onRefresh;
  final VoidCallback onOpenProfile;
  final VoidCallback onExplorePasses;
  final VoidCallback onOpenLiveStreams;
  final VoidCallback onOpenStudioSessions;
  final VoidCallback onOpenFullCalendar;
  final ValueChanged<ApiClassSession> onOpenSession;

  @override
  Widget build(BuildContext context) {
    final name = profile?.fullName ?? 'Member';
    final initial = profile?.initial ?? 'G';
    final credits = activeMembership?.creditBalance;
    final hasActivePass = activeMembership != null;

    return Scaffold(
      backgroundColor: GvyaColors.background,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: GvyaColors.primary,
          onRefresh: onRefresh,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(
              GvyaSpacing.lg,
              GvyaSpacing.md,
              GvyaSpacing.lg,
              GvyaSpacing.xl,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _GreetingHeader(
                  customerName: name,
                  initial: initial,
                  onAvatarTap: onOpenProfile,
                ),
                const SizedBox(height: GvyaSpacing.md),
                _AcademyCard(
                  academyName: academyConfig?.academyName ??
                      'GVYA • Guinness Vijay Yoga Academy',
                  subtitle: academyConfig != null
                      ? 'Academy timezone: ${academyConfig!.timezone} • Max ${academyConfig!.maxBookingsPerWeek} sessions/week'
                      : 'Mindful breathing, alignment, and holistic movement.',
                ),
                const SizedBox(height: GvyaSpacing.md),
                if (errorMessage != null && profile == null)
                  GvyaErrorStateCard(
                    title: 'Unable to load your studio',
                    message: errorMessage!,
                    onRetry: onRefresh,
                  )
                else if (isLoading && profile == null)
                  const GvyaLoadingStateCard(label: 'Loading your studio...')
                else ...[
                  _MembershipPassCard(
                    hasActivePass: hasActivePass,
                    credits: credits,
                    activePlanName: activeMembership?.plan.name,
                    weeklySummary: weeklySummary,
                    onExplorePasses: onExplorePasses,
                  ),
                  const SizedBox(height: GvyaSpacing.md),
                  Row(
                    children: [
                      Expanded(
                        child: _ShortcutCard(
                          icon: Icons.videocam_rounded,
                          iconColor: GvyaColors.onlineVideoBlue,
                          title: 'Live Streams',
                          subtitle: 'Join remote classes',
                          onTap: onOpenLiveStreams,
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: _ShortcutCard(
                          icon: Icons.spa_rounded,
                          iconColor: GvyaColors.primary,
                          title: 'Studio Sessions',
                          subtitle: 'In-person sanctuaries',
                          onTap: onOpenStudioSessions,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 26),
                  GvyaSectionHeader(
                    title: "Today's Yoga Offerings",
                    actionLabel: 'Full Calendar →',
                    onActionTap: onOpenFullCalendar,
                  ),
                  const SizedBox(height: 14),
                  if (todaysSessions.isEmpty)
                    _TodayOfferingsEmptyCard(onViewCalendar: onOpenFullCalendar)
                  else
                    ...todaysSessions.map(
                      (session) => Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: GvyaSurfaceCard(
                          hasShadow: true,
                          onTap: () => onOpenSession(session),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${session.localTimeLabel} • ${session.durationMinutes} min',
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
                                    label: session.isOnline
                                        ? 'ONLINE'
                                        : 'OFFLINE',
                                    backgroundColor: GvyaColors.surfaceCream,
                                    textColor: GvyaColors.primary,
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              Text(
                                session.title,
                                style: GvyaTypography.serifTitle(fontSize: 18),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${session.instructor.fullName} • ${session.remainingCapacity} spots left',
                                style: GvyaTypography.sans(
                                  fontSize: 13,
                                  color: GvyaColors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _GreetingHeader extends StatelessWidget {
  const _GreetingHeader({
    required this.customerName,
    required this.initial,
    required this.onAvatarTap,
  });

  final String customerName;
  final String initial;
  final VoidCallback onAvatarTap;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Namaste,',
                style: GvyaTypography.sans(
                  fontSize: 17,
                  fontWeight: FontWeight.w500,
                  color: GvyaColors.greetingSage,
                  height: 1.2,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                customerName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GvyaTypography.serifDisplay(fontSize: 30),
              ),
            ],
          ),
        ),
        const SizedBox(width: 12),
        Material(
          color: GvyaColors.surfaceCream,
          borderRadius: BorderRadius.circular(18),
          child: InkWell(
            onTap: onAvatarTap,
            borderRadius: BorderRadius.circular(18),
            child: Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: GvyaColors.border, width: 1),
              ),
              alignment: Alignment.center,
              child: Text(
                initial,
                style: GvyaTypography.serifTitle(
                  fontSize: 20,
                  fontWeight: FontWeight.w600,
                  color: GvyaColors.primary,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _AcademyCard extends StatelessWidget {
  const _AcademyCard({
    required this.academyName,
    required this.subtitle,
  });

  final String academyName;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      color: GvyaColors.surfaceCream,
      borderColor: GvyaColors.border,
      borderRadius: GvyaRadii.cardRadius,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          const GvyaIconBox(
            icon: Icons.campaign_outlined,
            size: 42,
            iconSize: 21,
            backgroundColor: GvyaColors.surfaceBlush,
            iconColor: GvyaColors.primary,
            circular: true,
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  academyName,
                  style: GvyaTypography.sans(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w700,
                    color: GvyaColors.textPrimary,
                    height: 1.25,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  subtitle,
                  style: GvyaTypography.sans(
                    fontSize: 13,
                    color: GvyaColors.textSecondary,
                    height: 1.35,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MembershipPassCard extends StatelessWidget {
  const _MembershipPassCard({
    required this.hasActivePass,
    required this.credits,
    required this.activePlanName,
    required this.weeklySummary,
    required this.onExplorePasses,
  });

  final bool hasActivePass;
  final int? credits;
  final String? activePlanName;
  final ApiWeeklySummary? weeklySummary;
  final VoidCallback onExplorePasses;

  @override
  Widget build(BuildContext context) {
    final headline = !hasActivePass
        ? '0 Class Credits'
        : credits == null
            ? 'Unlimited Pass'
            : '$credits Class Credits';

    final subtitle = !hasActivePass
        ? 'No active pass • Tap to explore packages'
        : '$activePlanName${weeklySummary != null ? ' • ${weeklySummary!.used}/${weeklySummary!.limit} booked this week' : ''}';

    return Material(
      color: GvyaColors.primary,
      borderRadius: GvyaRadii.largeCardRadius,
      child: InkWell(
        onTap: onExplorePasses,
        borderRadius: GvyaRadii.largeCardRadius,
        child: Container(
          decoration: BoxDecoration(
            borderRadius: GvyaRadii.largeCardRadius,
            boxShadow: const [
              BoxShadow(
                color: GvyaColors.shadowPrimary,
                blurRadius: 16,
                offset: Offset(0, 6),
              ),
            ],
          ),
          padding: const EdgeInsets.all(22),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(
                    child: GvyaStatusPill(
                      label: 'MEMBERSHIP PASS',
                      backgroundColor: Colors.white.withValues(alpha: 0.14),
                      borderColor: Colors.white.withValues(alpha: 0.22),
                      textColor: GvyaColors.textOnPrimary,
                      fontSize: 10.5,
                      letterSpacing: 0.8,
                      fontWeight: FontWeight.w700,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      leading: const Icon(
                        Icons.auto_awesome_rounded,
                        size: 13,
                        color: GvyaColors.textOnPrimary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      'Explore Passes',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GvyaTypography.sans(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w500,
                        color: GvyaColors.textOnPrimary,
                        decoration: TextDecoration.underline,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              Text(
                headline,
                style: GvyaTypography.sans(
                  fontSize: 31,
                  fontWeight: FontWeight.w700,
                  color: GvyaColors.textOnPrimary,
                  height: 1.15,
                  letterSpacing: -0.4,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                subtitle,
                style: GvyaTypography.sans(
                  fontSize: 13.5,
                  color: GvyaColors.textOnPrimaryMuted,
                  height: 1.3,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ShortcutCard extends StatelessWidget {
  const _ShortcutCard({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final Color iconColor;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      onTap: onTap,
      hasShadow: true,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 26, color: iconColor),
          const SizedBox(height: 12),
          Text(
            title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: GvyaTypography.sans(
              fontSize: 15.5,
              fontWeight: FontWeight.w700,
              color: GvyaColors.textPrimary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: GvyaTypography.sans(
              fontSize: 12.5,
              color: GvyaColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

class _TodayOfferingsEmptyCard extends StatelessWidget {
  const _TodayOfferingsEmptyCard({required this.onViewCalendar});

  final VoidCallback onViewCalendar;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      hasShadow: true,
      borderRadius: GvyaRadii.largeCardRadius,
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
      child: Column(
        children: [
          const Icon(
            Icons.event_available_outlined,
            size: 42,
            color: GvyaColors.textMuted,
          ),
          const SizedBox(height: 14),
          Text(
            'No classes scheduled for today',
            textAlign: TextAlign.center,
            style: GvyaTypography.sans(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: GvyaColors.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Check the full calendar for upcoming sessions.',
            textAlign: TextAlign.center,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
            ),
          ),
          const SizedBox(height: 18),
          OutlinedButton(
            onPressed: onViewCalendar,
            style: OutlinedButton.styleFrom(
              foregroundColor: GvyaColors.primary,
              side: const BorderSide(color: GvyaColors.primary, width: 1.2),
              shape: const RoundedRectangleBorder(
                borderRadius: GvyaRadii.buttonRadius,
              ),
              padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
            ),
            child: Text(
              'View Full Calendar',
              style: GvyaTypography.sans(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: GvyaColors.primary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
