import 'package:flutter/foundation.dart';

/// Environment-driven API configuration.
///
/// Pass `--dart-define=GVYA_API_BASE_URL=https://api.example.com/api/v1` for
/// staging/production builds. No production URL is hardcoded here.
abstract final class AppConfig {
  static const String _envBaseUrl = String.fromEnvironment('GVYA_API_BASE_URL');

  static String get apiBaseUrl {
    if (_envBaseUrl.trim().isNotEmpty) {
      return _envBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    }
    // Local development defaults only
    if (kIsWeb) {
      return 'http://localhost:3000/api/v1';
    }
    if (defaultTargetPlatform == TargetPlatform.android) {
      // Android emulator loopback to host machine
      return 'http://10.0.2.2:3000/api/v1';
    }
    return 'http://localhost:3000/api/v1';
  }

  static const Duration requestTimeout = Duration(seconds: 15);
  static const int maxGetRetries = 1;
}
