import 'package:flutter/material.dart';

import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';

class StudioPoliciesScreen extends StatelessWidget {
  const StudioPoliciesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text(
          'Studio Policies',
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(GvyaSpacing.lg),
        children: const [
          _PolicySection(
            title: 'Weekly Booking Limit',
            body:
                'Customers can hold a maximum of three counted sessions per academy week. Weekly boundaries are evaluated using GVYA’s configured academy timezone.',
          ),
          SizedBox(height: 12),
          _PolicySection(
            title: 'Cancellation & Credits',
            body:
                'Exact free-cancellation cutoffs, late-cancellation rules, no-show penalties, and credit restoration policies are pending final academy confirmation.',
          ),
          SizedBox(height: 12),
          _PolicySection(
            title: 'Live Sanctuary Etiquette',
            body:
                'Live sessions join with your microphone muted by default to preserve studio stillness. Please enter quietly and follow instructor guidance.',
          ),
          SizedBox(height: 12),
          _PolicySection(
            title: 'In-Studio Arrival & Mat Hygiene',
            body:
                'Arrive 10 minutes early for offline studio sessions, keep personal belongings organized, and ensure mats and props are clean after practice.',
          ),
        ],
      ),
    );
  }
}

class _PolicySection extends StatelessWidget {
  const _PolicySection({
    required this.title,
    required this.body,
  });

  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      hasShadow: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: GvyaTypography.serifTitle(fontSize: 19)),
          const SizedBox(height: 8),
          Text(
            body,
            style: GvyaTypography.sans(
              fontSize: 14,
              color: GvyaColors.textSecondary,
              height: 1.5,
            ),
          ),
        ],
      ),
    );
  }
}
