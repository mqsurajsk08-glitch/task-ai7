import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';
import 'task_detail_screen.dart';

class TasksScreen extends StatefulWidget {
  const TasksScreen({super.key});

  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  static const List<String> _statuses = ['ALL', 'NEW', 'ASSIGNED', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED', 'OVERDUE'];
  String _selectedStatus = 'ALL';
  List<dynamic> _tasks = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final qs = _selectedStatus == 'ALL' ? '' : '?status=$_selectedStatus';
    final res = await context.read<AuthProvider>().api.get('/tasks$qs');
    if (mounted) {
      setState(() {
        _tasks = res as List;
        _loading = false;
      });
    }
  }

  Color _statusColor(String status) {
    switch (status) {
      case 'APPROVED':
        return TaskTheme.successGreen;
      case 'OVERDUE':
        return TaskTheme.overdueRed;
      case 'SUBMITTED':
        return TaskTheme.accentBlue;
      default:
        return TaskTheme.pendingOrange;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Tasks')),
      body: Column(
        children: [
          SizedBox(
            height: 48,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              children: _statuses.map((s) {
                final selected = _selectedStatus == s;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(s),
                    selected: selected,
                    onSelected: (_) {
                      setState(() => _selectedStatus = s);
                      _load();
                    },
                  ),
                );
              }).toList(),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _tasks.isEmpty
                      ? const Center(child: Text('No tasks in this category.'))
                      : ListView.builder(
                          padding: const EdgeInsets.all(12),
                          itemCount: _tasks.length,
                          itemBuilder: (_, i) {
                            final t = _tasks[i];
                            return Card(
                              child: ListTile(
                                title: Text('${t['code']} • ${t['title']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                                subtitle: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('Priority: ${t['priority']} • Progress: ${t['progress']}%'),
                                    const SizedBox(height: 4),
                                    LinearProgressIndicator(value: ((t['progress'] ?? 0) as num).toDouble() / 100.0),
                                  ],
                                ),
                                trailing: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: _statusColor(t['status']).withOpacity(0.15),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text(t['status'], style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: _statusColor(t['status']))),
                                ),
                                onTap: () async {
                                  await Navigator.push(context, MaterialPageRoute(builder: (_) => TaskDetailScreen(taskId: t['id'])));
                                  _load();
                                },
                              ),
                            );
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }
}
