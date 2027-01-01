import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:gvya_customer_app/core/network/api_client.dart';
import 'package:gvya_customer_app/core/network/api_exception.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('attaches Bearer token and refreshes once on 401', () async {
    int tokenCalls = 0;
    int httpCalls = 0;

    final client = ApiClient(
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider: ({bool forceRefresh = false}) async {
        tokenCalls++;
        return forceRefresh ? 'fresh-token' : 'stale-token';
      },
      httpClient: MockClient((request) async {
        httpCalls++;
        if (request.headers['authorization'] == 'Bearer stale-token') {
          return http.Response(
            jsonEncode({
              'error': {
                'code': 'UNAUTHENTICATED',
                'message': 'Token expired',
                'requestId': 'req-1',
              },
            }),
            401,
          );
        }
        expect(request.headers['authorization'], 'Bearer fresh-token');
        return http.Response(jsonEncode({'ok': true}), 200);
      }),
    );

    final result = await client.get('/users/me') as Map<String, dynamic>;
    expect(result['ok'], true);
    expect(tokenCalls, 2);
    expect(httpCalls, 2);
    client.close();
  });

  test('calls onUnauthorized if refreshed token still returns 401', () async {
    bool signedOut = false;
    final client = ApiClient(
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider: ({bool forceRefresh = false}) async => 'bad-token',
      onUnauthorized: () => signedOut = true,
      httpClient: MockClient(
        (_) async => http.Response(
          jsonEncode({
            'error': {'code': 'UNAUTHENTICATED', 'message': 'Revoked'},
          }),
          401,
        ),
      ),
    );

    await expectLater(
      client.get('/users/me'),
      throwsA(isA<ApiException>().having((e) => e.isUnauthorized, '401', true)),
    );
    expect(signedOut, true);
    client.close();
  });

  for (final code in [400, 403, 404, 409, 500]) {
    test('maps HTTP $code response into ApiException', () async {
      final client = ApiClient(
        baseUrl: 'http://localhost:3000/api/v1',
        tokenProvider: ({bool forceRefresh = false}) async => 'valid-token',
        httpClient: MockClient(
          (_) async => http.Response(
            jsonEncode({
              'error': {
                'code': 'ERR_$code',
                'message': 'Error status $code',
                'requestId': 'req-$code',
              },
            }),
            code,
          ),
        ),
      );

      await expectLater(
        client.get('/classes/sessions'),
        throwsA(
          isA<ApiException>()
              .having((e) => e.statusCode, 'statusCode', code)
              .having((e) => e.code, 'code', 'ERR_$code'),
        ),
      );
      client.close();
    });
  }

  test('parses NestJS domain error envelope on 409 weekly limit', () async {
    final client = ApiClient(
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider: ({bool forceRefresh = false}) async => 'valid-token',
      httpClient: MockClient((request) async {
        expect(request.headers['Idempotency-Key'], 'idem-uuid-1234');
        return http.Response(
          jsonEncode({
            'error': {
              'code': 'BOOKING_WEEKLY_LIMIT_REACHED',
              'message':
                  'Maximum of 3 sessions per academy week has been reached.',
              'details': {'limit': 3, 'currentCount': 3},
              'requestId': 'req-weekly-4',
            },
          }),
          409,
        );
      }),
    );

    expect(
      () => client.post(
        '/bookings',
        body: {'sessionId': 'ses-1'},
        headers: {'Idempotency-Key': 'idem-uuid-1234'},
      ),
      throwsA(
        isA<ApiException>()
            .having((e) => e.code, 'code', 'BOOKING_WEEKLY_LIMIT_REACHED')
            .having((e) => e.statusCode, 'statusCode', 409)
            .having((e) => e.requestId, 'requestId', 'req-weekly-4'),
      ),
    );
    client.close();
  });

  test('does not automatically retry POST on network timeout', () async {
    int attempts = 0;
    final client = ApiClient(
      baseUrl: 'http://localhost:3000/api/v1',
      tokenProvider: ({bool forceRefresh = false}) async => 'valid-token',
      httpClient: MockClient((_) async {
        attempts++;
        throw TimeoutException('simulated timeout');
      }),
    );

    await expectLater(
      client.post('/bookings', body: {'sessionId': 's-1'}),
      throwsA(isA<ApiException>().having((e) => e.isNetworkError, 'net', true)),
    );
    expect(attempts, 1);
    client.close();
  });
}
