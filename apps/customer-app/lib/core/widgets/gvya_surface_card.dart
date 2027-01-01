import 'package:flutter/material.dart';

import '../theme/gvya_colors.dart';
import '../theme/gvya_spacing.dart';

/// Clean white or cream surface card with subtle beige hairline border.
class GvyaSurfaceCard extends StatelessWidget {
  const GvyaSurfaceCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(GvyaSpacing.md),
    this.color = GvyaColors.surface,
    this.borderColor = GvyaColors.border,
    this.borderRadius = GvyaRadii.cardRadius,
    this.onTap,
    this.hasShadow = false,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color color;
  final Color borderColor;
  final BorderRadius borderRadius;
  final VoidCallback? onTap;
  final bool hasShadow;

  @override
  Widget build(BuildContext context) {
    final decoration = BoxDecoration(
      color: color,
      borderRadius: borderRadius,
      border: Border.all(color: borderColor, width: 1),
      boxShadow: hasShadow
          ? const [
              BoxShadow(
                color: GvyaColors.shadowWarm,
                blurRadius: 12,
                offset: Offset(0, 4),
              ),
            ]
          : null,
    );

    if (onTap == null) {
      return Container(
        decoration: decoration,
        padding: padding,
        child: child,
      );
    }

    return Material(
      color: color,
      borderRadius: borderRadius,
      child: InkWell(
        onTap: onTap,
        borderRadius: borderRadius,
        child: Container(
          decoration: BoxDecoration(
            borderRadius: borderRadius,
            border: Border.all(color: borderColor, width: 1),
          ),
          padding: padding,
          child: child,
        ),
      ),
    );
  }
}
