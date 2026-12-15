import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';

class PerformanceScreen extends StatefulWidget {
  const PerformanceScreen({super.key});

  @override
  State<PerformanceScreen> createState() => _PerformanceScreenState();
}

class _PerformanceScreenState extends State<PerformanceScreen> {
  Map<String, dynamic>? _perf;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AuthProvider>().api.get('/performance/me');
    if (mounted) setState(() { _perf = res; _loading = false; });
  }

  @override
  Widget build(BuildContext context) {
    final daily = _perf?['daily'] ?? {};
    final weekly = _perf?['weekly'] ?? {};
    final monthly = _perf?['monthly'] ?? {};
    final review = _perf?['latestReview'];

    return Scaffold(
      appBar: AppBar(title: const Text('My Performance')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      _scoreCard('Daily', daily['totalScore'] ?? 0, TaskTheme.deepNavy),
                      _scoreCard('Weekly', weekly['totalScore'] ?? 0, TaskTheme.accentBlue),
                      _scoreCard('Monthly', monthly['totalScore'] ?? 0, TaskTheme.successGreen),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Monthly Breakdown', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                          const SizedBox(height: 8),
                          _metricRow('Attendance Percentage', '${monthly['attendancePercentage'] ?? 0}%'),
                          _metricRow('Task Completion Rate', '${monthly['taskCompletionRate'] ?? 0}%'),
                          _metricRow('Task Score', '${monthly['taskCompletionScore'] ?? 0}/100'),
                          _metricRow('Daily Reporting Score', '${monthly['dailyReportingScore'] ?? 0}/100'),
                          _metricRow('Target Progress', '${review?['targetProgress'] ?? monthly['productivityTargetsScore'] ?? 0}%'),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Quality Feedback & Manager Comments', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                          const SizedBox(height: 8),
                          Text('Quality Feedback: ${review?['qualityFeedback'] ?? 'No review recorded yet for this month.'}'),
                          const SizedBox(height: 6),
                          Text('Manager Comments: ${review?['managerComments'] ?? '—'}'),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }

  Widget _scoreCard(String label, dynamic score, Color color) {
    return Expanded(
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            children: [
              Text(label, style: const TextStyle(fontSize: 12, color: Colors.grey)),
              const SizedBox(height: 4),
              Text('$score', style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: color)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _metricRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [Text(label), Text(value, style: const TextStyle(fontWeight: FontWeight.bold))],
      ),
    );
  }
}
