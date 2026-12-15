import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiClient {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:4000/api/v1',
  );
  static const String wsUrl = String.fromEnvironment(
    'WS_BASE_URL',
    defaultValue: 'http://10.0.2.2:4000',
  );

  final FlutterSecureStorage _storage = const FlutterSecureStorage();
  static const _accessKey = 'task_ai7_access';
  static const _refreshKey = 'task_ai7_refresh';

  Future<String?> getAccessToken() => _storage.read(key: _accessKey);

  Future<void> saveTokens(String access, String refresh) async {
    await _storage.write(key: _accessKey, value: access);
    await _storage.write(key: _refreshKey, value: refresh);
  }

  Future<void> clearTokens() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
  }

  Future<bool> _refreshSession() async {
    final refresh = await _storage.read(key: _refreshKey);
    if (refresh == null) return false;
    final res = await http.post(
      Uri.parse('$baseUrl/auth/refresh'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'refreshToken': refresh}),
    );
    if (res.statusCode >= 200 && res.statusCode < 300) {
      final data = jsonDecode(res.body);
      await saveTokens(data['accessToken'], data['refreshToken']);
      return true;
    }
    await clearTokens();
    return false;
  }

  Future<dynamic> request(
    String method,
    String path, {
    Map<String, dynamic>? body,
  }) async {
    Future<http.Response> send() async {
      final token = await getAccessToken();
      final headers = <String, String>{
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };
      final uri = Uri.parse('$baseUrl$path');
      switch (method) {
        case 'GET':
          return http.get(uri, headers: headers);
        case 'POST':
          return http.post(uri, headers: headers, body: body != null ? jsonEncode(body) : null);
        case 'PATCH':
          return http.patch(uri, headers: headers, body: body != null ? jsonEncode(body) : null);
        case 'PUT':
          return http.put(uri, headers: headers, body: body != null ? jsonEncode(body) : null);
        default:
          throw Exception('Unsupported method $method');
      }
    }

    var res = await send();
    if (res.statusCode == 401 && path != '/auth/login') {
      final refreshed = await _refreshSession();
      if (refreshed) {
        res = await send();
      }
    }

    if (res.statusCode >= 200 && res.statusCode < 300) {
      if (res.body.isEmpty) return null;
      return jsonDecode(res.body);
    }

    String msg = 'Error ${res.statusCode}';
    try {
      final err = jsonDecode(res.body);
      msg = err['message']?.toString() ?? msg;
    } catch (_) {}
    throw Exception(msg);
  }

  Future<dynamic> get(String path) => request('GET', path);
  Future<dynamic> post(String path, [Map<String, dynamic>? body]) => request('POST', path, body: body);
  Future<dynamic> patch(String path, [Map<String, dynamic>? body]) => request('PATCH', path, body: body);

  Future<dynamic> uploadFile(String path, String filePath) async {
    final token = await getAccessToken();
    final req = http.MultipartRequest('POST', Uri.parse('$baseUrl$path'));
    if (token != null) req.headers['Authorization'] = 'Bearer $token';
    req.files.add(await http.MultipartFile.fromPath('file', filePath));
    final streamed = await req.send();
    final res = await http.Response.fromStream(streamed);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return jsonDecode(res.body);
    }
    throw Exception('Upload failed (${res.statusCode})');
  }
}
