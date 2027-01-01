import 'package:flutter/material.dart';

import '../theme/gvya_colors.dart';
import '../theme/gvya_typography.dart';

/// Editorial serif section header with optional trailing terracotta action link.
class GvyaSectionHeader extends StatelessWidget {
  const GvyaSectionHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onActionTap,
    this.fontSize = 21,
  });

  final String title;
  final String? actionLabel;
  final VoidCallback? onActionTap;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Text(
            title,
            style: GvyaTypography.serifTitle(fontSize: fontSize),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        if (actionLabel != null && onActionTap != null) ...[
          const SizedBox(width: 12),
          InkWell(
            onTap: onActionTap,
            borderRadius: BorderRadius.circular(8),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
              child: Text(
                actionLabel!,
                style: GvyaTypography.sans(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: GvyaColors.primary,
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}
