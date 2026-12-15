import 'package:flutter/material.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import 'api_client.dart';

class AuthProvider extends ChangeNotifier {
  final ApiClient api = ApiClient();
  Map<String, dynamic>? user;
  bool loading = true;
  bool darkMode = false;
  io.Socket? socket;

  AuthProvider() {
    restoreSession();
  }

  void toggleTheme() {
    darkMode = !darkMode;
    notifyListeners();
  }

  Future<void> restoreSession() async {
    final token = await api.getAccessToken();
    if (token == null) {
      loading = false;
      notifyListeners();
      return;
    }
    try {
      user = await api.get('/auth/me') as Map<String, dynamic>;
      await _connectSocket();
    } catch (_) {
      await api.clearTokens();
      user = null;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<bool> login(String email, String password, {String? mfaCode}) async {
    final res = await api.post('/auth/login', {
      'email': email.trim(),
      'password': password,
      if (mfaCode != null && mfaCode.isNotEmpty) 'mfaCode': mfaCode,
    }) as Map<String, dynamic>;

    if (res['mfaRequired'] == true) {
      return true;
    }
    await api.saveTokens(res['accessToken'], res['refreshToken']);
    user = res['user'] as Map<String, dynamic>;
    await _connectSocket();
    notifyListeners();
    return false;
  }

  Future<void> _connectSocket() async {
    final token = await api.getAccessToken();
    if (token == null) return;
    socket?.dispose();
    socket = io.io(
      '${ApiClient.wsUrl}/ws',
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': token})
          .disableAutoConnect()
          .build(),
    );
    socket?.connect();
  }

  Future<void> logout() async {
    try {
      await api.post('/auth/logout');
    } catch (_) {}
    socket?.dispose();
    socket = null;
    await api.clearTokens();
    user = null;
    notifyListeners();
  }
}
