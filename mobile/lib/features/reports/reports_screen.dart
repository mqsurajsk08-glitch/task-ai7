import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  final _workCtrl = TextEditingController();
  final _callsCtrl = TextEditingController(text: '0');
  final _meetingsCtrl = TextEditingController(text: '0');
  final _leadsCtrl = TextEditingController(text: '0');
  final _problemsCtrl = TextEditingController();
  final _planCtrl = TextEditingController();
  List<dynamic> _reports = [];
  String? _savedReportId;
  String? _statusMsg;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AuthProvider>().api.get('/reports');
    if (mounted) setState(() => _reports = res as List);
  }

  Future<void> _save({required bool submit}) async {
    if (_workCtrl.text.trim().isEmpty || _planCtrl.text.trim().isEmpty) {
      setState(() => _statusMsg = 'Work completed and tomorrow plan are required.');
      return;
    }
    final res = await context.read<AuthProvider>().api.post('/reports', {
      'workCompleted': _workCtrl.text.trim(),
      'customerCalls': int.tryParse(_callsCtrl.text) ?? 0,
      'meetingsConducted': int.tryParse(_meetingsCtrl.text) ?? 0,
      'leadsGenerated': int.tryParse(_leadsCtrl.text) ?? 0,
      'problemsFaced': _problemsCtrl.text.trim(),
      'tomorrowPlan': _planCtrl.text.trim(),
      'submit': submit,
    });
    setState(() {
      _savedReportId = res['id'];
      _statusMsg = submit ? 'Daily report submitted!' : 'Draft saved.';
    });
    _load();
  }

  Future<void> _attachFile() async {
    if (_savedReportId == null) {
      await _save(submit: false);
    }
    if (_savedReportId == null) return;
    final res = await FilePicker.platform.pickFiles();
    if (res?.files.single.path != null) {
      await context.read<AuthProvider>().api.uploadFile('/storage/upload?reportId=$_savedReportId&folder=reports', res!.files.single.path!);
      setState(() => _statusMsg = 'Attachment uploaded to daily report.');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Daily Work Report')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_statusMsg != null)
            Card(color: Colors.green.shade50, child: Padding(padding: const EdgeInsets.all(10), child: Text(_statusMsg!))),
          TextField(controller: _workCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Work Completed Today', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: TextField(controller: _callsCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Calls', border: OutlineInputBorder()))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _meetingsCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Meetings', border: OutlineInputBorder()))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _leadsCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Leads', border: OutlineInputBorder()))),
            ],
          ),
          const SizedBox(height: 10),
          TextField(controller: _problemsCtrl, maxLines: 2, decoration: const InputDecoration(labelText: 'Problems Faced', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _planCtrl, maxLines: 2, decoration: const InputDecoration(labelText: "Tomorrow's Plan", border: OutlineInputBorder())),
          const SizedBox(height: 10),
          OutlinedButton.icon(onPressed: _attachFile, icon: const Icon(Icons.attach_file), label: const Text('Attach Document')),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: OutlinedButton(onPressed: () => _save(submit: false), child: const Text('Save Draft'))),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton(
                  onPressed: () => _save(submit: true),
                  style: FilledButton.styleFrom(backgroundColor: TaskTheme.deepNavy),
                  child: const Text('Submit Report'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          const Text('Recent Daily Reports', style: TextStyle(fontWeight: FontWeight.bold)),
          ..._reports.take(10).map((r) => Card(
                child: ListTile(
                  title: Text((r['reportDate'] ?? '').toString().substring(0, 10)),
                  subtitle: Text(r['workCompleted'] ?? '', maxLines: 2, overflow: TextOverflow.ellipsis),
                  trailing: Chip(label: Text(r['status'] ?? '')),
                ),
              )),
        ],
      ),
    );
  }
}
