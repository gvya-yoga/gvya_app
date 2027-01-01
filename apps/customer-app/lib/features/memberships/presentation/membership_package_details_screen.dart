import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';

class MembershipPackageDetailsScreen extends StatelessWidget {
  const MembershipPackageDetailsScreen({
    super.key,
    required this.plan,
  });

  final ApiMembershipPlan plan;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text(
          'Package Details',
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
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    plan.name,
                    style: GvyaTypography.serifDisplay(fontSize: 26),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '${plan.formattedPrice}  •  ${plan.durationDays} days  •  ${plan.creditsLabel}',
                    style: GvyaTypography.sans(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: GvyaColors.primary,
                    ),
                  ),
                  if (plan.description != null) ...[
                    const SizedBox(height: 14),
                    Text(
                      plan.description!,
                      style: GvyaTypography.sans(
                        fontSize: 14,
                        color: GvyaColors.textSecondary,
                        height: 1.5,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            GvyaSurfaceCard(
              color: GvyaColors.surfaceCream,
              borderColor: GvyaColors.borderStrong,
              child: Text(
                'Online checkout via Razorpay is deferred to Phase 5 (with server-calculated orders and signed webhook verification). No fake payment is simulated in this phase.',
                style: GvyaTypography.sans(
                  fontSize: 13,
                  color: GvyaColors.textSecondary,
                  height: 1.45,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
