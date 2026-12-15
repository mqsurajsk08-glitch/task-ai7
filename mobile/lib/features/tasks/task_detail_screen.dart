import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';

class TaskDetailScreen extends StatefulWidget {
  final String taskId;
  const TaskDetailScreen({super.key, required this.taskId});

  @override
  State<TaskDetailScreen> createState() => _TaskDetailScreenState();
}

class _TaskDetailScreenState extends State<TaskDetailScreen> {
  Map<String, dynamic>? _task;
  double _progress = 0;
  final _commentCtrl = TextEditingController();
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AuthProvider>().api.get('/tasks/${widget.taskId}');
    if (mounted) {
      setState(() {
        _task = res;
        _progress = ((res['progress'] ?? 0) as num).toDouble();
        _loading = false;
      });
    }
  }

  Future<void> _saveProgress() async {
    await context.read<AuthProvider>().api.patch('/tasks/${widget.taskId}/progress', {'progress': _progress.round()});
    _load();
  }

  Future<void> _submitWork() async {
    await context.read<AuthProvider>().api.post('/tasks/${widget.taskId}/submit', {'note': 'Submitted from mobile app'});
    _load();
  }

  Future<void> _addComment() async {
    if (_commentCtrl.text.trim().isEmpty) return;
    await context.read<AuthProvider>().api.post('/tasks/${widget.taskId}/comments', {'content': _commentCtrl.text.trim()});
    _commentCtrl.clear();
    _load();
  }

  Future<void> _attachFile() async {
    final result = await FilePicker.platform.pickFiles();
    if (result?.files.single.path != null) {
      await context.read<AuthProvider>().api.uploadFile('/storage/upload?taskId=${widget.taskId}&folder=tasks', result!.files.single.path!);
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading || _task == null) {
      return Scaffold(appBar: AppBar(title: const Text('Task Details')), body: const Center(child: CircularProgressIndicator()));
    }
    final t = _task!;
    final mgr = t['createdBy']?['profile'];
    final comments = (t['comments'] as List?) ?? [];
    final attachments = (t['attachments'] as List?) ?? [];

    return Scaffold(
      appBar: AppBar(title: Text(t['code'] ?? 'Task')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(t['title'] ?? '', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          Text('Priority: ${t['priority']} • Status: ${t['status']}', style: const TextStyle(fontSize: 12, color: Colors.grey)),
          Text('Assigned Manager: ${mgr != null ? '${mgr['firstName']} ${mgr['lastName']}' : '—'}', style: const TextStyle(fontSize: 12, color: Colors.grey)),
          Text('Deadline: ${(t['deadline'] ?? '').toString().substring(0, 16)} UTC', style: const TextStyle(fontSize: 12, color: Colors.grey)),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Instructions', style: TextStyle(fontWeight: FontWeight.bold)),
                  const SizedBox(height: 4),
                  Text(t['instructions'] ?? ''),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Progress: ${_progress.round()}%', style: const TextStyle(fontWeight: FontWeight.bold)),
                  Slider(
                    value: _progress,
                    min: 0,
                    max: 100,
                    divisions: 20,
                    onChanged: (v) => setState(() => _progress = v),
                  ),
                  Row(
                    children: [
                      Expanded(child: OutlinedButton(onPressed: _saveProgress, child: const Text('Update Progress'))),
                      const SizedBox(width: 8),
                      Expanded(
                        child: FilledButton(
                          onPressed: _submitWork,
                          style: FilledButton.styleFrom(backgroundColor: TaskTheme.successGreen),
                          child: const Text('Submit Work'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Attachments (${attachments.length})', style: const TextStyle(fontWeight: FontWeight.bold)),
              TextButton.icon(onPressed: _attachFile, icon: const Icon(Icons.attach_file), label: const Text('Upload')),
            ],
          ),
          ...attachments.map((a) => ListTile(dense: true, leading: const Icon(Icons.insert_drive_file), title: Text(a['fileName'] ?? ''))),
          const SizedBox(height: 12),
          const Text('Comments', style: TextStyle(fontWeight: FontWeight.bold)),
          ...comments.map((c) => Card(
                child: ListTile(
                  dense: true,
                  title: Text(c['user']?['profile']?['firstName'] ?? 'User', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                  subtitle: Text(c['content'] ?? ''),
                ),
              )),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: TextField(controller: _commentCtrl, decoration: const InputDecoration(hintText: 'Add comment...', border: OutlineInputBorder()))),
              const SizedBox(width: 8),
              IconButton.filled(onPressed: _addComment, icon: const Icon(Icons.send)),
            ],
          ),
        ],
      ),
    );
  }
}
