import 'dart:convert';

/// Typed representation of the NestJS standard error envelope:
/// `{ "error": { "code": "...", "message": "...", "details": {...}, "requestId": "..." } }`
class ApiException implements Exception {
  const ApiException({
    required this.code,
    required this.message,
    required this.statusCode,
    this.details,
    this.requestId,
  });

  final String code;
  final String message;
  final int statusCode;
  final Map<String, dynamic>? details;
  final String? requestId;

  bool get isUnauthorized => statusCode == 401;
  bool get isForbidden => statusCode == 403;
  bool get isNotFound => statusCode == 404;
  bool get isConflict => statusCode == 409;
  bool get isNetworkError => statusCode == 0;

  factory ApiException.fromResponse(int statusCode, String body) {
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map<String, dynamic> && decoded['error'] is Map<String, dynamic>) {
        final err = decoded['error'] as Map<String, dynamic>;
        return ApiException(
          code: (err['code'] as String?) ?? 'HTTP_$statusCode',
          message: (err['message'] as String?) ?? 'Request failed ($statusCode).',
          statusCode: statusCode,
          details: err['details'] is Map<String, dynamic>
              ? err['details'] as Map<String, dynamic>
              : null,
          requestId: err['requestId'] as String?,
        );
      }
    } catch (_) {
      // Fall through to generic message below without leaking raw body.
    }
    return ApiException(
      code: 'HTTP_$statusCode',
      message: statusCode >= 500
          ? 'The server encountered an error. Please try again.'
          : 'Request failed ($statusCode).',
      statusCode: statusCode,
    );
  }

  factory ApiException.network(String message) {
    return ApiException(
      code: 'NETWORK_ERROR',
      message: message,
      statusCode: 0,
    );
  }

  factory ApiException.unauthenticated([String message = 'Please sign in to continue.']) {
    return ApiException(
      code: 'UNAUTHENTICATED',
      message: message,
      statusCode: 401,
    );
  }

  @override
  String toString() => 'ApiException($code, $statusCode): $message';
}
