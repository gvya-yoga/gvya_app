import 'package:flutter/material.dart';

import '../theme/gvya_colors.dart';
import '../theme/gvya_spacing.dart';
import '../theme/gvya_typography.dart';

/// Compact pill label used for role, credits, membership pass, and live status.
class GvyaStatusPill extends StatelessWidget {
  const GvyaStatusPill({
    super.key,
    required this.label,
    this.backgroundColor = GvyaColors.surfaceCream,
    this.textColor = GvyaColors.primary,
    this.borderColor,
    this.leading,
    this.padding = const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
    this.fontSize = 12,
    this.letterSpacing = 0.2,
    this.fontWeight = FontWeight.w600,
  });

  final String label;
  final Color backgroundColor;
  final Color textColor;
  final Color? borderColor;
  final Widget? leading;
  final EdgeInsetsGeometry padding;
  final double fontSize;
  final double letterSpacing;
  final FontWeight fontWeight;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(GvyaRadii.pill),
        border: borderColor == null ? null : Border.all(color: borderColor!),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (leading != null) ...[
            leading!,
            const SizedBox(width: 6),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: GvyaTypography.sans(
                fontSize: fontSize,
                fontWeight: fontWeight,
                color: textColor,
                letterSpacing: letterSpacing,
                height: 1.1,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
