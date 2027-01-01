import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'gvya_colors.dart';
import 'gvya_typography.dart';

abstract final class GvyaTheme {
  static ThemeData light() {
    final textTheme = GvyaTypography.buildTextTheme();

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: GvyaColors.background,
      colorScheme: const ColorScheme.light(
        primary: GvyaColors.primary,
        onPrimary: GvyaColors.textOnPrimary,
        secondary: GvyaColors.surfaceCream,
        onSecondary: GvyaColors.textPrimary,
        surface: GvyaColors.surface,
        onSurface: GvyaColors.textPrimary,
        error: GvyaColors.liveStreamRed,
        onError: Colors.white,
        outline: GvyaColors.border,
      ),
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: GvyaColors.appBarSurface,
        foregroundColor: GvyaColors.textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: true,
        titleTextStyle: GvyaTypography.serifTitle(fontSize: 22),
        systemOverlayStyle: const SystemUiOverlayStyle(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: Brightness.dark,
          statusBarBrightness: Brightness.light,
          systemNavigationBarColor: GvyaColors.surface,
          systemNavigationBarIconBrightness: Brightness.dark,
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: GvyaColors.divider,
        thickness: 1,
        space: 1,
      ),
      splashFactory: InkRipple.splashFactory,
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: GvyaColors.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
    );
  }
}
