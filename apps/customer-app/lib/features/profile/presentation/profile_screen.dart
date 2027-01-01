import 'package:flutter/material.dart';

import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_icon_box.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import '../../instructor/presentation/instructor_sessions_screen.dart';
import '../../reservations/presentation/my_reservations_screen.dart';
import 'account_settings_screen.dart';
import 'activity_history_screen.dart';
import 'edit_personal_info_screen.dart';
import 'privacy_policy_screen.dart';
import 'studio_policies_screen.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({
    super.key,
    required this.store,
    required this.onOpenMemberships,
    required this.onOpenSchedule,
    required this.onSignOut,
  });

  final CustomerSessionStore store;
  final VoidCallback onOpenMemberships;
  final VoidCallback onOpenSchedule;
  final Future<void> Function() onSignOut;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: store,
      builder: (context, _) {
        final profile = store.profile;
        final active = store.activeMembership;
        final creditsLabel = active == null
            ? '0 Class Credits Available'
            : active.creditBalance == null
                ? 'Unlimited Active Pass'
                : '${active.creditBalance} Class Credits Available';

        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            backgroundColor: GvyaColors.background,
            title: Text(
              'My Studio Profile',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
            actions: [
              IconButton(
                tooltip: 'Edit personal information',
                onPressed: profile == null
                    ? null
                    : () {
                        Navigator.push(
                          context,
                          MaterialPageRoute<void>(
                            builder: (_) =>
                                EditPersonalInfoScreen(store: store),
                          ),
                        );
                      },
                icon: const Icon(
                  Icons.edit_outlined,
                  color: GvyaColors.primary,
                  size: 22,
                ),
              ),
              const SizedBox(width: 4),
            ],
          ),
          body: RefreshIndicator(
            color: GvyaColors.primary,
            onRefresh: store.loadAll,
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(
                GvyaSpacing.lg,
                GvyaSpacing.sm,
                GvyaSpacing.lg,
                GvyaSpacing.xl,
              ),
              child: profile == null
                  ? store.errorMessage != null
                      ? GvyaErrorStateCard(
                          title: 'Unable to load profile',
                          message: store.errorMessage!,
                          onRetry: store.loadAll,
                        )
                      : const GvyaLoadingStateCard(label: 'Loading profile...')
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        GvyaSurfaceCard(
                          hasShadow: true,
                          borderRadius: GvyaRadii.largeCardRadius,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 24,
                            vertical: 26,
                          ),
                          child: Column(
                            children: [
                              Container(
                                width: 78,
                                height: 78,
                                decoration: BoxDecoration(
                                  color: GvyaColors.surfaceCream,
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: GvyaColors.primary,
                                    width: 2,
                                  ),
                                ),
                                alignment: Alignment.center,
                                child: Text(
                                  profile.initial,
                                  style: GvyaTypography.sans(
                                    fontSize: 30,
                                    fontWeight: FontWeight.w700,
                                    color: GvyaColors.primary,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 16),
                              Text(
                                profile.fullName,
                                textAlign: TextAlign.center,
                                style: GvyaTypography.sans(
                                  fontSize: 23,
                                  fontWeight: FontWeight.w700,
                                  color: GvyaColors.textPrimary,
                                ),
                              ),
                              if (profile.email != null) ...[
                                const SizedBox(height: 6),
                                Text(
                                  profile.email!,
                                  textAlign: TextAlign.center,
                                  style: GvyaTypography.sans(
                                    fontSize: 14.5,
                                    color: GvyaColors.textSecondary,
                                  ),
                                ),
                              ],
                              if (profile.phone != null &&
                                  profile.phone!.isNotEmpty) ...[
                                const SizedBox(height: 3),
                                Text(
                                  profile.phone!,
                                  textAlign: TextAlign.center,
                                  style: GvyaTypography.sans(
                                    fontSize: 14.5,
                                    color: GvyaColors.textSecondary,
                                  ),
                                ),
                              ],
                              const SizedBox(height: 14),
                              GvyaStatusPill(
                                label: profile.role,
                                backgroundColor: GvyaColors.surfaceCream,
                                borderColor: GvyaColors.border,
                                textColor: GvyaColors.primary,
                                fontSize: 11.5,
                                letterSpacing: 0.7,
                                fontWeight: FontWeight.w700,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 6,
                                ),
                              ),
                              const SizedBox(height: 14),
                              GvyaStatusPill(
                                label: creditsLabel,
                                backgroundColor: GvyaColors.surfaceCream,
                                borderColor: GvyaColors.border,
                                textColor: GvyaColors.primaryDark,
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 18,
                                  vertical: 8,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: GvyaSpacing.lg),
                        GvyaSurfaceCard(
                          hasShadow: true,
                          borderRadius: GvyaRadii.largeCardRadius,
                          padding: EdgeInsets.zero,
                          child: Column(
                            children: [
                              _ProfileMenuRow(
                                icon: Icons.person_outline_rounded,
                                title: 'Personal Information',
                                subtitle: 'Update full name and phone number',
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute<void>(
                                      builder: (_) => EditPersonalInfoScreen(
                                        store: store,
                                      ),
                                    ),
                                  );
                                },
                              ),
                              const _MenuDivider(),
                              _ProfileMenuRow(
                                icon: Icons.history_rounded,
                                title: 'Activity & Attendance Log',
                                subtitle:
                                    'Chronological timeline of bookings and attendance',
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute<void>(
                                      builder: (_) => ActivityHistoryScreen(
                                        store: store,
                                      ),
                                    ),
                                  );
                                },
                              ),
                              const _MenuDivider(),
                              _ProfileMenuRow(
                                icon: Icons.card_membership_outlined,
                                title: 'Passes & Subscriptions',
                                subtitle: 'View active passes and plans',
                                onTap: onOpenMemberships,
                              ),
                              const _MenuDivider(),
                              _ProfileMenuRow(
                                icon: Icons.bookmark_border_rounded,
                                title: 'My Reservations',
                                subtitle:
                                    'Upcoming, completed, and cancelled bookings',
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute<void>(
                                      builder: (_) => MyReservationsScreen(
                                        store: store,
                                        onBrowseSchedule: onOpenSchedule,
                                      ),
                                    ),
                                  );
                                },
                              ),
                              const _MenuDivider(),
                              _ProfileMenuRow(
                                icon: Icons.shield_outlined,
                                title: 'Studio Policies & Regulations',
                                subtitle:
                                    'Cancellation rules, mat hygiene, and arrival times',
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute<void>(
                                      builder: (_) =>
                                          const StudioPoliciesScreen(),
                                    ),
                                  );
                                },
                              ),
                              const _MenuDivider(),
                              _ProfileMenuRow(
                                icon: Icons.lock_outline_rounded,
                                title: 'Privacy Policy',
                                subtitle:
                                    'How we protect your account and practice data',
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute<void>(
                                      builder: (_) =>
                                          const PrivacyPolicyScreen(),
                                    ),
                                  );
                                },
                              ),
                              const _MenuDivider(),
                              if (profile.role == 'INSTRUCTOR' ||
                                  profile.role == 'ADMIN') ...[
                                _ProfileMenuRow(
                                  icon: Icons.co_present_outlined,
                                  title: 'Instructor Online Classes',
                                  subtitle:
                                      'Host assigned classes and view live attendance',
                                  onTap: () {
                                    Navigator.push(
                                      context,
                                      MaterialPageRoute<void>(
                                        builder: (_) =>
                                            InstructorSessionsScreen(
                                          store: store,
                                        ),
                                      ),
                                    );
                                  },
                                ),
                                const _MenuDivider(),
                              ],
                              _ProfileMenuRow(
                                icon: Icons.settings_outlined,
                                title: 'Account Settings',
                                subtitle: 'Display timezone and sign out',
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute<void>(
                                      builder: (_) => AccountSettingsScreen(
                                        store: store,
                                        onSignOut: onSignOut,
                                      ),
                                    ),
                                  );
                                },
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
            ),
          ),
        );
      },
    );
  }
}

class _ProfileMenuRow extends StatelessWidget {
  const _ProfileMenuRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            GvyaIconBox(
              icon: icon,
              size: 42,
              iconSize: 20,
              backgroundColor: GvyaColors.surfaceCream,
              iconColor: GvyaColors.primary,
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: GvyaTypography.sans(
                      fontSize: 15.5,
                      fontWeight: FontWeight.w600,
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
            const SizedBox(width: 8),
            const Icon(
              Icons.chevron_right_rounded,
              size: 20,
              color: GvyaColors.textMuted,
            ),
          ],
        ),
      ),
    );
  }
}

class _MenuDivider extends StatelessWidget {
  const _MenuDivider();

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.only(left: 72),
      child: Divider(height: 1),
    );
  }
}
