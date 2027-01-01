import 'package:flutter/material.dart';

import '../theme/gvya_colors.dart';
import '../theme/gvya_spacing.dart';

/// Soft cream rounded icon container used in Profile rows and announcement cards.
class GvyaIconBox extends StatelessWidget {
  const GvyaIconBox({
    super.key,
    required this.icon,
    this.size = 42,
    this.iconSize = 20,
    this.backgroundColor = GvyaColors.surfaceCream,
    this.iconColor = GvyaColors.primary,
    this.circular = false,
  });

  final IconData icon;
  final double size;
  final double iconSize;
  final Color backgroundColor;
  final Color iconColor;
  final bool circular;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: backgroundColor,
        shape: circular ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: circular ? null : GvyaRadii.iconBoxRadius,
      ),
      alignment: Alignment.center,
      child: Icon(icon, size: iconSize, color: iconColor),
    );
  }
}
