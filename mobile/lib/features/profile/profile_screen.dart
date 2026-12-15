import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  List<dynamic> _notifications = [];

  @override
  void initState() {
    super.initState();
    _loadNotifications();
  }

  Future<void> _loadNotifications() async {
    try {
      final list = await context.read<AuthProvider>().api.get('/notifications');
      if (mounted) setState(() => _notifications = list as List);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final user = auth.user ?? {};
    final profile = user['profile'] ?? {};
    final role = user['role'] ?? {};

    return Scaffold(
      appBar: AppBar(title: const Text('Profile & Alerts')),
      body: RefreshIndicator(
        onRefresh: _loadNotifications,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: ListTile(
                title: Text('${profile['firstName'] ?? ''} ${profile['lastName'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.bold)),
                subtitle: Text('${profile['designation'] ?? ''} • ${role['name'] ?? ''}\n${user['email'] ?? ''}'),
                isThreeLine: true,
              ),
            ),
            SwitchListTile(
              title: const Text('Dark Mode'),
              value: auth.darkMode,
              onChanged: (_) => auth.toggleTheme(),
            ),
            const Divider(),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Recent Notifications', style: TextStyle(fontWeight: FontWeight.bold)),
                TextButton(
                  onPressed: () async {
                    await auth.api.post('/notifications/read-all');
                    _loadNotifications();
                  },
                  child: const Text('Mark All Read'),
                ),
              ],
            ),
            ..._notifications.take(15).map((n) => Card(
                  child: ListTile(
                    dense: true,
                    title: Text(n['title'] ?? '', style: TextStyle(fontWeight: n['isRead'] == true ? FontWeight.normal : FontWeight.bold)),
                    subtitle: Text(n['message'] ?? ''),
                  ),
                )),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: () => auth.logout(),
              icon: const Icon(Icons.logout, color: Colors.red),
              label: const Text('Sign Out', style: TextStyle(color: Colors.red)),
            ),
          ],
        ),
      ),
    );
  }
}
