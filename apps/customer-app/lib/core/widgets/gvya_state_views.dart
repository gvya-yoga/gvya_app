import 'package:flutter/material.dart';

import '../theme/gvya_colors.dart';
import '../theme/gvya_spacing.dart';
import '../theme/gvya_typography.dart';
import 'gvya_surface_card.dart';

/// Consistent empty, error, and loading state blocks matching the GVYA palette.
class GvyaEmptyStateCard extends StatelessWidget {
  const GvyaEmptyStateCard({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      hasShadow: true,
      borderRadius: GvyaRadii.largeCardRadius,
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 42, color: GvyaColors.textMuted),
          const SizedBox(height: 14),
          Text(
            title,
            textAlign: TextAlign.center,
            style: GvyaTypography.sans(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: GvyaColors.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            subtitle,
            textAlign: TextAlign.center,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
              height: 1.4,
            ),
          ),
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: 18),
            OutlinedButton(
              onPressed: onAction,
              style: OutlinedButton.styleFrom(
                foregroundColor: GvyaColors.primary,
                side: const BorderSide(color: GvyaColors.primary, width: 1.2),
                shape: const RoundedRectangleBorder(
                  borderRadius: GvyaRadii.buttonRadius,
                ),
                padding: const EdgeInsets.symmetric(
                  horizontal: 22,
                  vertical: 12,
                ),
              ),
              child: Text(actionLabel!),
            ),
          ],
        ],
      ),
    );
  }
}

class GvyaErrorStateCard extends StatelessWidget {
  const GvyaErrorStateCard({
    super.key,
    required this.title,
    required this.message,
    required this.onRetry,
  });

  final String title;
  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      color: GvyaColors.surfaceCream,
      borderColor: GvyaColors.borderStrong,
      borderRadius: GvyaRadii.largeCardRadius,
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 26),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            Icons.cloud_off_outlined,
            size: 40,
            color: GvyaColors.primary,
          ),
          const SizedBox(height: 12),
          Text(
            title,
            textAlign: TextAlign.center,
            style: GvyaTypography.sans(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: GvyaColors.textPrimary,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            message,
            textAlign: TextAlign.center,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
              height: 1.45,
            ),
          ),
          const SizedBox(height: 18),
          FilledButton(
            onPressed: onRetry,
            style: FilledButton.styleFrom(
              backgroundColor: GvyaColors.primary,
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
              shape: const RoundedRectangleBorder(
                borderRadius: GvyaRadii.buttonRadius,
              ),
            ),
            child: const Text('Retry'),
          ),
        ],
      ),
    );
  }
}

class GvyaLoadingStateCard extends StatelessWidget {
  const GvyaLoadingStateCard({
    super.key,
    this.label = 'Loading...',
  });

  final String label;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      borderRadius: GvyaRadii.largeCardRadius,
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(
            width: 26,
            height: 26,
            child: CircularProgressIndicator(
              strokeWidth: 2.4,
              color: GvyaColors.primary,
            ),
          ),
          const SizedBox(height: 14),
          Text(
            label,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
