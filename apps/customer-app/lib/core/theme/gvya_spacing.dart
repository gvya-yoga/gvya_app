import 'package:flutter/material.dart';

/// Shared spacing, corner radius, and elevation tokens.
abstract final class GvyaSpacing {
  static const double xxs = 4;
  static const double xs = 8;
  static const double sm = 12;
  static const double md = 16;
  static const double lg = 20;
  static const double xl = 24;
  static const double xxl = 32;

  static const EdgeInsets pageHorizontal = EdgeInsets.symmetric(horizontal: lg);
}

abstract final class GvyaRadii {
  static const double sm = 10;
  static const double md = 14;
  static const double lg = 16;
  static const double xl = 20;
  static const double pill = 999;

  static const BorderRadius cardRadius = BorderRadius.all(Radius.circular(lg));
  static const BorderRadius largeCardRadius = BorderRadius.all(
    Radius.circular(xl),
  );
  static const BorderRadius buttonRadius = BorderRadius.all(
    Radius.circular(12),
  );
  static const BorderRadius iconBoxRadius = BorderRadius.all(
    Radius.circular(sm),
  );
}
