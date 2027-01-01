import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_section_header.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'membership_package_details_screen.dart';

class MembershipsScreen extends StatelessWidget {
  const MembershipsScreen({
    super.key,
    required this.store,
  });

  final CustomerSessionStore store;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: store,
      builder: (context, _) {
        final active = store.activeMembership;
        final plans = store.plans;

        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            backgroundColor: GvyaColors.background,
            title: Text(
              'Studio Memberships',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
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
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _ActiveMembershipCard(
                    activeMembership: active,
                    weeklyLimit: store.academyConfig?.maxBookingsPerWeek ?? 3,
                    onTap: active == null
                        ? null
                        : () => _openCreditLedgerSheet(context, active),
                  ),
                  const SizedBox(height: 24),
                  const GvyaSectionHeader(
                    title: 'Available Packages',
                    fontSize: 21,
                  ),
                  const SizedBox(height: 14),
                  if (store.isLoading && plans.isEmpty)
                    const GvyaLoadingStateCard(label: 'Loading packages...')
                  else if (store.errorMessage != null && plans.isEmpty)
                    GvyaErrorStateCard(
                      title: 'Unable to load packages',
                      message: store.errorMessage!,
                      onRetry: store.loadAll,
                    )
                  else if (plans.isEmpty)
                    const GvyaEmptyStateCard(
                      icon: Icons.card_membership_outlined,
                      title: 'No membership plans published',
                      subtitle:
                          'Membership packages will appear here once published by GVYA.',
                    )
                  else
                    ...plans.map(
                      (pkg) => Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _PackageCard(
                          plan: pkg,
                          onTap: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute<void>(
                                builder: (_) =>
                                    MembershipPackageDetailsScreen(plan: pkg),
                              ),
                            );
                          },
                        ),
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

  void _openCreditLedgerSheet(
    BuildContext context,
    ApiUserMembership membership,
  ) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (_) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
            child: FutureBuilder<List<ApiCreditLedgerEntry>>(
              future: store.fetchCreditLedger(membership.id),
              builder: (_, snapshot) {
                return Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      membership.plan.name,
                      style: GvyaTypography.serifTitle(fontSize: 21),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Valid ${membership.validityRangeLabel}',
                      style: GvyaTypography.sans(
                        fontSize: 13.5,
                        color: GvyaColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 16),
                    if (snapshot.connectionState == ConnectionState.waiting)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 20),
                        child: Center(
                          child: CircularProgressIndicator(
                            color: GvyaColors.primary,
                          ),
                        ),
                      )
                    else if (snapshot.hasError)
                      Text(
                        'Unable to load credit history right now.',
                        style: GvyaTypography.sans(
                          fontSize: 13.5,
                          color: GvyaColors.liveStreamRed,
                        ),
                      )
                    else if ((snapshot.data ?? const []).isEmpty)
                      Text(
                        membership.creditBalance == null
                            ? 'Unlimited plan (subject to weekly booking cap). No credit entries recorded.'
                            : 'No credit ledger entries recorded yet.',
                        style: GvyaTypography.sans(
                          fontSize: 13.5,
                          color: GvyaColors.textSecondary,
                        ),
                      )
                    else
                      ...snapshot.data!.take(6).map(
                            (entry) => Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      entry.reason.replaceAll('_', ' '),
                                      style: GvyaTypography.sans(
                                        fontSize: 13.5,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                  Text(
                                    entry.delta > 0
                                        ? '+${entry.delta}'
                                        : '${entry.delta}',
                                    style: GvyaTypography.sans(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w700,
                                      color: entry.delta > 0
                                          ? GvyaColors.greetingSage
                                          : GvyaColors.primary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                  ],
                );
              },
            ),
          ),
        );
      },
    );
  }
}

class _ActiveMembershipCard extends StatelessWidget {
  const _ActiveMembershipCard({
    required this.activeMembership,
    required this.weeklyLimit,
    this.onTap,
  });

  final ApiUserMembership? activeMembership;
  final int weeklyLimit;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final hasActive = activeMembership != null;
    final creditsText = !hasActive
        ? '0 Class Credits'
        : activeMembership!.creditBalance == null
            ? 'Unlimited Pass'
            : '${activeMembership!.creditBalance} Class Credits';

    return Material(
      color: GvyaColors.primary,
      borderRadius: GvyaRadii.largeCardRadius,
      child: InkWell(
        onTap: onTap,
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
          GvyaStatusPill(
            label: hasActive ? 'ACTIVE MEMBERSHIP' : 'NO ACTIVE PASS',
            backgroundColor: Colors.white.withValues(alpha: 0.14),
            borderColor: Colors.white.withValues(alpha: 0.22),
            textColor: Colors.white,
            fontSize: 10.5,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.8,
          ),
          const SizedBox(height: 16),
          Text(
            creditsText,
            style: GvyaTypography.sans(
              fontSize: 28,
              fontWeight: FontWeight.w700,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            hasActive
                ? '${activeMembership!.plan.name} • Valid ${activeMembership!.validityRangeLabel}'
                : 'Contact GVYA or complete checkout in Phase 5 once Razorpay is enabled.',
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textOnPrimaryMuted,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            'Weekly booking allowance: up to $weeklyLimit sessions / academy week',
            style: GvyaTypography.sans(
              fontSize: 12.5,
              color: Colors.white.withValues(alpha: 0.88),
            ),
          ),
        ],
      ),
        ),
      ),
    );
  }
}

class _PackageCard extends StatelessWidget {
  const _PackageCard({
    required this.plan,
    required this.onTap,
  });

  final ApiMembershipPlan plan;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      onTap: onTap,
      hasShadow: true,
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            plan.name,
            style: GvyaTypography.serifTitle(fontSize: 19),
          ),
          if (plan.description != null && plan.description!.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              plan.description!,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: GvyaTypography.sans(
                fontSize: 13.5,
                color: GvyaColors.textSecondary,
              ),
            ),
          ],
          const SizedBox(height: 14),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                plan.formattedPrice,
                style: GvyaTypography.sans(
                  fontSize: 22,
                  fontWeight: FontWeight.w700,
                  color: GvyaColors.primary,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  '${plan.durationDays} days • ${plan.creditsLabel}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GvyaTypography.sans(
                    fontSize: 12.5,
                    color: GvyaColors.textMuted,
                  ),
                ),
              ),
              const Icon(
                Icons.chevron_right_rounded,
                size: 20,
                color: GvyaColors.textMuted,
              ),
            ],
          ),
        ],
      ),
    );
  }
}
