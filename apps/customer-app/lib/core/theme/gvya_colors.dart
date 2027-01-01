import 'package:flutter/material.dart';

/// GVYA design system color tokens derived directly from the reference design.
abstract final class GvyaColors {
  // Warm ivory / cream canvas
  static const Color background = Color(0xFFFAF6F0);
  static const Color appBarSurface = Color(0xFFFAF6F0);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceCream = Color(0xFFF5EFE6);
  static const Color surfaceMuted = Color(0xFFEFE8DE);
  static const Color surfaceBlush = Color(0xFFF1E3DC);
  static const Color surfaceDark = Color(0xFF1F242B);

  // Brand primary — deep terracotta / rust red
  static const Color primary = Color(0xFF8C2D19);
  static const Color primaryDark = Color(0xFF722312);
  static const Color primarySoft = Color(0xFFF4E4DD);

  // Secondary / subtle accents matching reference screens
  static const Color greetingSage = Color(0xFF7D9376);
  static const Color liveStreamRed = Color(0xFFA82020);
  static const Color onlineVideoBlue = Color(0xFF2563EB);

  // Borders & dividers
  static const Color border = Color(0xFFE8DFD3);
  static const Color borderStrong = Color(0xFFD5C9B9);
  static const Color chipBorder = Color(0xFF4A423A);
  static const Color divider = Color(0xFFECE4D9);

  // Typography colors
  static const Color textPrimary = Color(0xFF1F1A17);
  static const Color textSecondary = Color(0xFF6B6259);
  static const Color textMuted = Color(0xFF8D847A);
  static const Color textOnDark = Color(0xFFFFFFFF);
  static const Color textOnDarkMuted = Color(0xFFC7CBD2);
  static const Color textOnPrimary = Color(0xFFFFFFFF);
  static const Color textOnPrimaryMuted = Color(0xFFEBD9D3);

  // Shadows (soft and minimal)
  static const Color shadowWarm = Color(0x0D1F1A17);
  static const Color shadowPrimary = Color(0x228C2D19);
}
