import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../config/app_config.dart';
import 'api_exception.dart';

typedef TokenProvider = Future<String?> Function({bool forceRefresh});

/// Centralized HTTP client for the GVYA NestJS backend.
///
/// - Attaches `Authorization: Bearer <FIREBASE_ID_TOKEN>` automatically.
/// - On `401`, refreshes the Firebase ID token once and retries cleanly.
/// - Safe retry on transient network timeouts for `GET` requests only.
/// - Never retries non-idempotent mutations automatically (use `Idempotency-Key` explicitly).
class ApiClient {
  ApiClient({
    required this.tokenProvider,
    this.onUnauthorized,
    http.Client? httpClient,
    String? baseUrl,
  })  : _http = httpClient ?? http.Client(),
        baseUrl = (baseUrl ?? AppConfig.apiBaseUrl).replaceAll(RegExp(r'/+$'), '');

  final String baseUrl;
  final TokenProvider tokenProvider;
  final VoidCallback? onUnauthorized;
  final http.Client _http;

  Future<dynamic> get(
    String path, {
    Map<String, String>? queryParameters,
    bool requiresAuth = true,
  }) {
    return _sendWithAuthRetry(
      method: 'GET',
      path: path,
      queryParameters: queryParameters,
      requiresAuth: requiresAuth,
    );
  }

  Future<dynamic> post(
    String path, {
    Map<String, dynamic>? body,
    Map<String, String>? headers,
    bool requiresAuth = true,
  }) {
    return _sendWithAuthRetry(
      method: 'POST',
      path: path,
      body: body,
      extraHeaders: headers,
      requiresAuth: requiresAuth,
    );
  }

  Future<dynamic> patch(
    String path, {
    Map<String, dynamic>? body,
    Map<String, String>? headers,
    bool requiresAuth = true,
  }) {
    return _sendWithAuthRetry(
      method: 'PATCH',
      path: path,
      body: body,
      extraHeaders: headers,
      requiresAuth: requiresAuth,
    );
  }

  Future<dynamic> delete(
    String path, {
    bool requiresAuth = true,
  }) {
    return _sendWithAuthRetry(
      method: 'DELETE',
      path: path,
      requiresAuth: requiresAuth,
    );
  }

  Uri _buildUri(String path, Map<String, String>? queryParameters) {
    final normalizedPath = path.startsWith('/') ? path : '/$path';
    final uri = Uri.parse('$baseUrl$normalizedPath');
    if (queryParameters == null || queryParameters.isEmpty) {
      return uri;
    }
    return uri.replace(queryParameters: queryParameters);
  }

  Future<dynamic> _sendWithAuthRetry({
    required String method,
    required String path,
    Map<String, String>? queryParameters,
    Map<String, dynamic>? body,
    Map<String, String>? extraHeaders,
    required bool requiresAuth,
    bool hasRefreshedToken = false,
    int attempt = 0,
  }) async {
    final headers = <String, String>{
      HttpHeaders.acceptHeader: 'application/json',
      if (body != null) HttpHeaders.contentTypeHeader: 'application/json; charset=UTF-8',
      ...?extraHeaders,
    };

    if (requiresAuth) {
      final token = await tokenProvider(forceRefresh: hasRefreshedToken);
      if (token == null || token.isEmpty) {
        onUnauthorized?.call();
        throw ApiException.unauthenticated();
      }
      headers[HttpHeaders.authorizationHeader] = 'Bearer $token';
    }

    final uri = _buildUri(path, queryParameters);
    http.Response response;
    try {
      final encoded = body != null ? jsonEncode(body) : null;
      final Future<http.Response> requestFuture = switch (method) {
        'GET' => _http.get(uri, headers: headers),
        'POST' => _http.post(uri, headers: headers, body: encoded),
        'PATCH' => _http.patch(uri, headers: headers, body: encoded),
        'DELETE' => _http.delete(uri, headers: headers),
        _ => throw ArgumentError('Unsupported HTTP method: $method'),
      };
      response = await requestFuture.timeout(AppConfig.requestTimeout);
    } on TimeoutException {
      if (method == 'GET' && attempt < AppConfig.maxGetRetries) {
        return _sendWithAuthRetry(
          method: method,
          path: path,
          queryParameters: queryParameters,
          body: body,
          extraHeaders: extraHeaders,
          requiresAuth: requiresAuth,
          hasRefreshedToken: hasRefreshedToken,
          attempt: attempt + 1,
        );
      }
      throw ApiException.network('Request timed out. Please check your connection and try again.');
    } on SocketException {
      if (method == 'GET' && attempt < AppConfig.maxGetRetries) {
        return _sendWithAuthRetry(
          method: method,
          path: path,
          queryParameters: queryParameters,
          body: body,
          extraHeaders: extraHeaders,
          requiresAuth: requiresAuth,
          hasRefreshedToken: hasRefreshedToken,
          attempt: attempt + 1,
        );
      }
      throw ApiException.network('Unable to reach GVYA servers. Check your internet connection.');
    } on http.ClientException {
      throw ApiException.network('Network connection error. Please try again.');
    }

    if (response.statusCode == 401 && requiresAuth && !hasRefreshedToken) {
      return _sendWithAuthRetry(
        method: method,
        path: path,
        queryParameters: queryParameters,
        body: body,
        extraHeaders: extraHeaders,
        requiresAuth: requiresAuth,
        hasRefreshedToken: true,
        attempt: attempt,
      );
    }

    if (response.statusCode == 401 && requiresAuth) {
      onUnauthorized?.call();
      throw ApiException.fromResponse(response.statusCode, response.body);
    }

    if (response.statusCode == 204 || response.body.trim().isEmpty) {
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return null;
      }
      throw ApiException.fromResponse(response.statusCode, response.body);
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return jsonDecode(response.body);
    }

    throw ApiException.fromResponse(response.statusCode, response.body);
  }

  void close() {
    _http.close();
  }
}

typedef VoidCallback = void Function();
