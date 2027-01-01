import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'gvya_colors.dart';

/// Editorial serif headings paired with clean sans-serif body typography.
abstract final class GvyaTypography {
  static TextStyle serifDisplay({
    double fontSize = 30,
    FontWeight fontWeight = FontWeight.w700,
    Color color = GvyaColors.textPrimary,
    double height = 1.15,
    double letterSpacing = -0.3,
  }) {
    return GoogleFonts.playfairDisplay(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      height: height,
      letterSpacing: letterSpacing,
    );
  }

  static TextStyle serifTitle({
    double fontSize = 22,
    FontWeight fontWeight = FontWeight.w700,
    Color color = GvyaColors.textPrimary,
    double height = 1.2,
    double letterSpacing = -0.2,
  }) {
    return GoogleFonts.playfairDisplay(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      height: height,
      letterSpacing: letterSpacing,
    );
  }

  static TextStyle sans({
    double fontSize = 14,
    FontWeight fontWeight = FontWeight.w400,
    Color color = GvyaColors.textPrimary,
    double height = 1.4,
    double letterSpacing = 0,
    TextDecoration? decoration,
  }) {
    return GoogleFonts.inter(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      height: height,
      letterSpacing: letterSpacing,
      decoration: decoration,
    );
  }

  static TextTheme buildTextTheme() {
    return TextTheme(
      displaySmall: serifDisplay(),
      headlineSmall: serifTitle(),
      titleLarge: serifTitle(fontSize: 20),
      titleMedium: sans(fontSize: 16, fontWeight: FontWeight.w600),
      titleSmall: sans(fontSize: 14, fontWeight: FontWeight.w600),
      bodyLarge: sans(fontSize: 15, color: GvyaColors.textPrimary),
      bodyMedium: sans(fontSize: 14, color: GvyaColors.textSecondary),
      bodySmall: sans(fontSize: 12.5, color: GvyaColors.textMuted),
      labelLarge: sans(fontSize: 14, fontWeight: FontWeight.w600),
      labelMedium: sans(fontSize: 12, fontWeight: FontWeight.w600),
      labelSmall: sans(fontSize: 11, fontWeight: FontWeight.w500),
    );
  }
}
