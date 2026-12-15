import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';

class LeadsScreen extends StatefulWidget {
  const LeadsScreen({super.key});

  @override
  State<LeadsScreen> createState() => _LeadsScreenState();
}

class _LeadsScreenState extends State<LeadsScreen> {
  static const List<String> _stages = [
    'NEW_LEAD',
    'CONTACTED',
    'INTERESTED',
    'MEETING_SCHEDULED',
    'MEETING_COMPLETED',
    'PROPOSAL_SHARED',
    'NEGOTIATION',
    'WON',
    'LOST',
  ];

  List<dynamic> _leads = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AuthProvider>().api.get('/crm/leads');
    if (mounted) setState(() { _leads = res as List; _loading = false; });
  }

  void _openCreateLead() {
    final nameCtrl = TextEditingController();
    final companyCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final productCtrl = TextEditingController();
    final valueCtrl = TextEditingController(text: '0');

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Sales Lead'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Customer Name')),
              TextField(controller: companyCtrl, decoration: const InputDecoration(labelText: 'Company Name')),
              TextField(controller: phoneCtrl, decoration: const InputDecoration(labelText: 'Contact Number')),
              TextField(controller: emailCtrl, decoration: const InputDecoration(labelText: 'Email')),
              TextField(controller: productCtrl, decoration: const InputDecoration(labelText: 'Product Interest')),
              TextField(controller: valueCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Estimated Deal Value')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              await context.read<AuthProvider>().api.post('/crm/leads', {
                'customerName': nameCtrl.text,
                'companyName': companyCtrl.text,
                'contactNumber': phoneCtrl.text,
                if (emailCtrl.text.isNotEmpty) 'email': emailCtrl.text,
                'productInterest': productCtrl.text,
                'estimatedDealValue': double.tryParse(valueCtrl.text) ?? 0,
              });
              if (ctx.mounted) Navigator.pop(ctx);
              _load();
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }

  void _openLogActivity(Map<String, dynamic> lead) {
    String actType = 'CALL';
    String newStatus = lead['status'];
    final summaryCtrl = TextEditingController();
    final followUpCtrl = TextEditingController();

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Update ${lead['leadCode']}'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                value: actType,
                items: ['CALL', 'MEETING', 'FOLLOW_UP', 'NOTE', 'EMAIL']
                    .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                    .toList(),
                onChanged: (v) => actType = v ?? 'CALL',
                decoration: const InputDecoration(labelText: 'Interaction Type'),
              ),
              DropdownButtonFormField<String>(
                value: newStatus,
                items: _stages.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                onChanged: (v) => newStatus = v ?? lead['status'],
                decoration: const InputDecoration(labelText: 'Sales Stage'),
              ),
              TextField(controller: summaryCtrl, decoration: const InputDecoration(labelText: 'Notes / Meeting Summary')),
              TextField(controller: followUpCtrl, decoration: const InputDecoration(labelText: 'Next Follow-Up (YYYY-MM-DD)')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              await context.read<AuthProvider>().api.post('/crm/leads/${lead['id']}/activities', {
                'activityType': actType,
                'summary': summaryCtrl.text.isEmpty ? 'Updated lead status' : summaryCtrl.text,
                'newStatus': newStatus,
                if (followUpCtrl.text.isNotEmpty) 'nextFollowUpDate': '${followUpCtrl.text}T10:00:00.000Z',
              });
              if (ctx.mounted) Navigator.pop(ctx);
              _load();
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Sales Leads')),
      floatingActionButton: FloatingActionButton(
        onPressed: _openCreateLead,
        backgroundColor: TaskTheme.deepNavy,
        child: const Icon(Icons.add, color: Colors.white),
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _leads.isEmpty
                ? const Center(child: Text('No leads assigned.'))
                : ListView.builder(
                    padding: const EdgeInsets.all(12),
                    itemCount: _leads.length,
                    itemBuilder: (_, i) {
                      final l = _leads[i];
                      return Card(
                        child: ListTile(
                          title: Text('${l['leadCode']} • ${l['customerName']}', style: const TextStyle(fontWeight: FontWeight.bold)),
                          subtitle: Text('${l['companyName'] ?? ''} • ${l['contactNumber']}\nStage: ${l['status']}'),
                          isThreeLine: true,
                          trailing: IconButton(
                            icon: const Icon(Icons.edit_note),
                            onPressed: () => _openLogActivity(l),
                          ),
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
