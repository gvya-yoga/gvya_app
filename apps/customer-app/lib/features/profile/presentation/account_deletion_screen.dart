import 'package:flutter/material.dart';

import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';

/// Honestly presents account deletion as unavailable until a backend endpoint exists.
class AccountDeletionScreen extends StatelessWidget {
  const AccountDeletionScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text(
          'Account Deletion',
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(GvyaSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            GvyaSurfaceCard(
              color: const Color(0xFFFBE9E9),
              borderColor: GvyaColors.liveStreamRed.withValues(alpha: 0.35),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Before deleting your account',
                    style: GvyaTypography.sans(
                      fontSize: 15.5,
                      fontWeight: FontWeight.w700,
                      color: GvyaColors.liveStreamRed,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '• Deleting your account revokes access to future bookings and live classes.\n• Financial and tax ledger records may be retained per applicable law.\n• Final retention timelines require confirmation by GVYA.',
                    style: GvyaTypography.sans(
                      fontSize: 13.5,
                      color: GvyaColors.textPrimary,
                      height: 1.5,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            GvyaSurfaceCard(
              color: GvyaColors.surfaceCream,
              borderColor: GvyaColors.borderStrong,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'In-App Deletion Not Yet Available',
                    style: GvyaTypography.sans(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: GvyaColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'The GVYA backend does not yet expose an account deletion request endpoint. To request permanent account removal right now, please contact GVYA academy support directly.',
                    style: GvyaTypography.sans(
                      fontSize: 13.5,
                      color: GvyaColors.textSecondary,
                      height: 1.45,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            const FilledButton(
              onPressed: null,
              child: Text('Account Deletion Unavailable (Backend Pending)'),
            ),
          ],
        ),
      ),
    );
  }
}
