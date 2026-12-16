import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';
import '../ai/ai_screen.dart';
import '../crm/leads_screen.dart';
import '../reports/reports_screen.dart';

class HomeScreen extends StatefulWidget {
  final ValueChanged<int> onNavigateTab;
  const HomeScreen({super.key, required this.onNavigateTab});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Map<String, dynamic>? _home;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await context.read<AuthProvider>().api.get('/analytics/mobile-home');
      if (mounted) setState(() { _home = res; _loading = false; });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _formatIstTime(String? iso) {
    if (iso == null) return 'Not checked in';
    final dt = DateTime.parse(iso).toUtc().add(const Duration(hours: 5, minutes: 30));
    return DateFormat('hh:mm a').format(dt);
  }

  @override
  Widget build(BuildContext context) {
    final emp = _home?['employee'] ?? {};
    final att = _home?['attendance'] ?? {};
    final tasks = _home?['tasksSummary'] ?? {};
    final reportReminder = _home?['dailyReportReminder'] ?? {};
    final dailyQuote = _home?['dailyQuote'] as Map<String, dynamic>?;
    final followUps = (_home?['upcomingFollowUps'] as List?) ?? [];
    final unread = _home?['unreadNotificationsCount'] ?? 0;

    return Scaffold(
      appBar: AppBar(
        title: const Text('TASK by AI7', style: TextStyle(fontWeight: FontWeight.bold)),
        actions: [
          IconButton(
            icon: Badge(label: Text('$unread'), isLabelVisible: unread > 0, child: const Icon(Icons.notifications_outlined)),
            onPressed: () => widget.onNavigateTab(4),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  // Header Card
                  Card(
                    child: ListTile(
                      leading: CircleAvatar(
                        backgroundColor: TaskTheme.deepNavy,
                        backgroundImage: emp['photoUrl'] != null ? NetworkImage(emp['photoUrl']) : null,
                        child: emp['photoUrl'] == null
                            ? Text((emp['name'] ?? 'AI').toString().substring(0, 2).toUpperCase(), style: const TextStyle(color: Colors.white))
                            : null,
                      ),
                      title: Text(emp['name'] ?? 'Team Member', style: const TextStyle(fontWeight: FontWeight.bold)),
                      subtitle: Text('${emp['designation'] ?? ''} • ${_home?['todayIst'] ?? ''} IST'),
                      trailing: Chip(
                        label: Text(att['status'] ?? 'NOT_CHECKED_IN', style: const TextStyle(fontSize: 11)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  if (dailyQuote != null) ...[
                    Card(
                      color: Colors.blue.shade50,
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Icon(Icons.auto_awesome, size: 16, color: TaskTheme.accentBlue),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    'Daily Inspiration • ${dailyQuote['departmentName'] ?? 'AI7'}',
                                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: TaskTheme.accentBlue),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              '“${dailyQuote['line1'] ?? ''}',
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: TaskTheme.deepNavy),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${dailyQuote['line2'] ?? ''}”',
                              style: TextStyle(fontSize: 13, color: Colors.grey.shade800),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  // Attendance & Task Summary Row
                  Row(
                    children: [
                      Expanded(
                        child: Card(
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('Check-In (IST)', style: TextStyle(fontSize: 11, color: Colors.grey)),
                                const SizedBox(height: 4),
                                Text(_formatIstTime(att['checkInAt']), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                              ],
                            ),
                          ),
                        ),
                      ),
                      Expanded(
                        child: Card(
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('Tasks (Pending / Done)', style: TextStyle(fontSize: 11, color: Colors.grey)),
                                const SizedBox(height: 4),
                                Text('${tasks['pendingCount'] ?? 0} / ${tasks['completedCount'] ?? 0}',
                                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  // Daily Report Reminder
                  Card(
                    color: reportReminder['submittedToday'] == true ? Colors.green.shade50 : Colors.orange.shade50,
                    child: ListTile(
                      leading: Icon(
                        reportReminder['submittedToday'] == true ? Icons.check_circle : Icons.edit_note,
                        color: reportReminder['submittedToday'] == true ? TaskTheme.successGreen : TaskTheme.pendingOrange,
                      ),
                      title: Text(
                        reportReminder['submittedToday'] == true ? 'Daily Report Submitted' : 'Daily Report Reminder',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                      subtitle: Text('Status: ${reportReminder['status'] ?? 'NOT_STARTED'}'),
                      trailing: TextButton(
                        onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ReportsScreen())),
                        child: const Text('Open'),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Secondary Navigation Shortcuts (TASK AI, Daily Reports, Sales Leads)
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AiScreen())),
                          icon: const Icon(Icons.smart_toy_outlined, size: 18),
                          label: const Text('TASK AI'),
                          style: FilledButton.styleFrom(backgroundColor: TaskTheme.deepNavy),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ReportsScreen())),
                          icon: const Icon(Icons.description_outlined, size: 18),
                          label: const Text('Reports'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const LeadsScreen())),
                          icon: const Icon(Icons.business_center_outlined, size: 18),
                          label: const Text('Leads'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Today's Tasks
                  const Text("Today's Tasks", style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  const SizedBox(height: 6),
                  if (((tasks['todaysTasks'] as List?) ?? []).isEmpty)
                    const Card(child: Padding(padding: EdgeInsets.all(14), child: Text('No pending tasks right now.'))),
                  ...((tasks['todaysTasks'] as List?) ?? []).map((t) => Card(
                        child: ListTile(
                          title: Text('${t['code']} • ${t['title']}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                          subtitle: Text('Priority: ${t['priority']} • ${t['progress']}%'),
                          trailing: Text(t['status'], style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                          onTap: () => widget.onNavigateTab(1),
                        ),
                      )),

                  const SizedBox(height: 16),
                  const Text('Upcoming Follow-Ups', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  const SizedBox(height: 6),
                  if (followUps.isEmpty)
                    const Card(child: Padding(padding: EdgeInsets.all(14), child: Text('No upcoming customer follow-ups.'))),
                  ...followUps.map((l) => Card(
                        child: ListTile(
                          title: Text('${l['leadCode']} • ${l['customerName']}'),
                          subtitle: Text('${l['companyName'] ?? ''} • Stage: ${l['status']}'),
                          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const LeadsScreen())),
                        ),
                      )),
                ],
              ),
      ),
    );
  }
}
