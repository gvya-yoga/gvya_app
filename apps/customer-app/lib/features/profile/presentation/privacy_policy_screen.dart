import 'package:flutter/material.dart';

import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';

class PrivacyPolicyScreen extends StatelessWidget {
  const PrivacyPolicyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text(
          'Privacy Policy',
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(GvyaSpacing.lg),
        children: [
          GvyaSurfaceCard(
            hasShadow: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Account & Practice Data',
                  style: GvyaTypography.serifTitle(fontSize: 19),
                ),
                const SizedBox(height: 8),
                Text(
                  'GVYA stores only the profile, reservation, membership, and payment ledger information needed to operate your academy account securely.',
                  style: GvyaTypography.sans(
                    fontSize: 14,
                    color: GvyaColors.textSecondary,
                    height: 1.5,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          GvyaSurfaceCard(
            hasShadow: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Access Control & Storage',
                  style: GvyaTypography.serifTitle(fontSize: 19),
                ),
                const SizedBox(height: 8),
                Text(
                  'Access is separated strictly by role (Customer, Instructor, Administrator). Private class materials and recordings are served only via short-lived authorized links.',
                  style: GvyaTypography.sans(
                    fontSize: 14,
                    color: GvyaColors.textSecondary,
                    height: 1.5,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          GvyaSurfaceCard(
            color: GvyaColors.surfaceCream,
            child: Text(
              'Final legal privacy terms, medical waiver copy, and financial record retention durations are pending review by GVYA before public launch.',
              style: GvyaTypography.sans(
                fontSize: 13,
                color: GvyaColors.textSecondary,
                height: 1.45,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
