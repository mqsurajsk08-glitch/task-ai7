import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';

class AiScreen extends StatefulWidget {
  const AiScreen({super.key});

  @override
  State<AiScreen> createState() => _AiScreenState();
}

class _AiScreenState extends State<AiScreen> {
  final _ctrl = TextEditingController();
  final List<Map<String, dynamic>> _messages = [];
  String? _conversationId;
  bool _sending = false;

  static const _prompts = [
    'What are my pending tasks?',
    'What is my performance this month?',
    'Which leads need follow-up?',
    'Summarize my daily work.',
    "Help me prepare today's work plan.",
  ];

  Future<void> _send(String text) async {
    final trimmed = text.trim();
    if (trimmed.isEmpty || _sending) return;
    setState(() {
      _messages.add({'role': 'user', 'content': trimmed});
      _ctrl.clear();
      _sending = true;
    });
    try {
      final res = await context.read<AuthProvider>().api.post('/ai/chat', {
        'message': trimmed,
        if (_conversationId != null) 'conversationId': _conversationId,
      });
      _conversationId = res['conversationId'];
      if (mounted) {
        setState(() {
          _messages.add({
            'role': 'assistant',
            'content': res['answer'],
            'period': res['reportingPeriod'],
            'freshness': res['dataFreshness'],
            'requiresConfirm': res['requiresConfirm'] == true,
            'actionLogId': res['actionLogId'],
          });
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _messages.add({'role': 'assistant', 'content': e.toString()}));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _confirmAction(String actionLogId, bool confirm, int index) async {
    final res = await context.read<AuthProvider>().api.post('/ai/confirm', {
      'actionLogId': actionLogId,
      'confirm': confirm,
    });
    setState(() {
      _messages[index]['requiresConfirm'] = false;
      _messages[index]['content'] =
          '${_messages[index]['content']}\n\n${confirm ? 'Confirmed & Executed.' : res['message']}';
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('TASK AI Assistant')),
      body: Column(
        children: [
          SizedBox(
            height: 48,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              children: _prompts
                  .map((p) => Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ActionChip(label: Text(p, style: const TextStyle(fontSize: 11)), onPressed: () => _send(p)),
                      ))
                  .toList(),
            ),
          ),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.all(14),
              itemCount: _messages.length,
              itemBuilder: (_, i) {
                final m = _messages[i];
                final isUser = m['role'] == 'user';
                return Align(
                  alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    constraints: const BoxConstraints(maxWidth: 320),
                    decoration: BoxDecoration(
                      color: isUser ? TaskTheme.deepNavy : Theme.of(context).cardColor,
                      borderRadius: BorderRadius.circular(14),
                      border: isUser ? null : Border.all(color: Colors.grey.shade300),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(m['content'] ?? '', style: TextStyle(color: isUser ? Colors.white : null, fontSize: 13)),
                        if (m['period'] != null)
                          Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Text('${m['period']} • ${m['freshness']}', style: const TextStyle(fontSize: 10, color: Colors.grey)),
                          ),
                        if (m['requiresConfirm'] == true && m['actionLogId'] != null)
                          Row(
                            children: [
                              TextButton(onPressed: () => _confirmAction(m['actionLogId'], true, i), child: const Text('Confirm')),
                              TextButton(onPressed: () => _confirmAction(m['actionLogId'], false, i), child: const Text('Cancel')),
                            ],
                          ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          if (_sending) const LinearProgressIndicator(),
          Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Expanded(child: TextField(controller: _ctrl, decoration: const InputDecoration(hintText: 'Ask TASK AI...', border: OutlineInputBorder()))),
                const SizedBox(width: 8),
                IconButton.filled(onPressed: () => _send(_ctrl.text), icon: const Icon(Icons.send)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
