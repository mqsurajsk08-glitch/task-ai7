import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../core/auth_provider.dart';
import '../../core/theme.dart';

class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key});

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  Map<String, dynamic>? _today;
  Map<String, dynamic>? _summary;
  List<dynamic> _history = [];
  bool _loading = true;
  String? _statusMsg;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final api = context.read<AuthProvider>().api;
    final month = DateFormat('yyyy-MM').format(DateTime.now().toUtc().add(const Duration(hours: 5, minutes: 30)));
    try {
      final results = await Future.wait([
        api.get('/attendance/today'),
        api.get('/attendance/summary?month=$month'),
        api.get('/attendance'),
      ]);
      if (mounted) {
        setState(() {
          _today = results[0];
          _summary = results[1];
          _history = results[2] as List;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _statusMsg = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  Future<Position?> _getAuthorizedPositionOnce() async {
    final enabled = await Geolocator.isLocationServiceEnabled();
    if (!enabled) return null;
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) {
      perm = await Geolocator.requestPermission();
    }
    if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
      return null;
    }
    // Single point-in-time read only (never continuous background tracking)
    return Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high));
  }

  Future<void> _checkIn() async {
    try {
      final pos = await _getAuthorizedPositionOnce();
      await context.read<AuthProvider>().api.post('/attendance/check-in', {
        if (pos != null) 'latitude': pos.latitude,
        if (pos != null) 'longitude': pos.longitude,
      });
      setState(() => _statusMsg = 'Checked in successfully.');
      _load();
    } catch (e) {
      setState(() => _statusMsg = e.toString().replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _checkOut() async {
    try {
      final pos = await _getAuthorizedPositionOnce();
      await context.read<AuthProvider>().api.post('/attendance/check-out', {
        if (pos != null) 'latitude': pos.latitude,
        if (pos != null) 'longitude': pos.longitude,
      });
      setState(() => _statusMsg = 'Checked out successfully.');
      _load();
    } catch (e) {
      setState(() => _statusMsg = e.toString().replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _toggleBreak(bool onBreak) async {
    try {
      await context.read<AuthProvider>().api.post(onBreak ? '/attendance/break/end' : '/attendance/break/start');
      _load();
    } catch (e) {
      setState(() => _statusMsg = e.toString().replaceFirst('Exception: ', ''));
    }
  }

  void _openLeaveDialog() {
    String leaveType = 'CASUAL';
    final startCtrl = TextEditingController(text: DateFormat('yyyy-MM-dd').format(DateTime.now()));
    final endCtrl = TextEditingController(text: DateFormat('yyyy-MM-dd').format(DateTime.now()));
    final daysCtrl = TextEditingController(text: '1');
    final reasonCtrl = TextEditingController();

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request Leave'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                value: leaveType,
                items: ['CASUAL', 'SICK', 'EARNED', 'COMP_OFF', 'UNPAID']
                    .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                    .toList(),
                onChanged: (v) => leaveType = v ?? 'CASUAL',
                decoration: const InputDecoration(labelText: 'Leave Type'),
              ),
              TextField(controller: startCtrl, decoration: const InputDecoration(labelText: 'Start Date (YYYY-MM-DD)')),
              TextField(controller: endCtrl, decoration: const InputDecoration(labelText: 'End Date (YYYY-MM-DD)')),
              TextField(controller: daysCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Total Days')),
              TextField(controller: reasonCtrl, decoration: const InputDecoration(labelText: 'Reason')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              await context.read<AuthProvider>().api.post('/attendance/leaves', {
                'leaveType': leaveType,
                'startDate': startCtrl.text,
                'endDate': endCtrl.text,
                'totalDays': double.tryParse(daysCtrl.text) ?? 1,
                'reason': reasonCtrl.text,
              });
              if (ctx.mounted) Navigator.pop(ctx);
              setState(() => _statusMsg = 'Leave request submitted.');
            },
            child: const Text('Submit'),
          ),
        ],
      ),
    );
  }

  void _openCorrectionDialog() {
    final dateCtrl = TextEditingController(text: DateFormat('yyyy-MM-dd').format(DateTime.now()));
    final reasonCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Attendance Correction'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: dateCtrl, decoration: const InputDecoration(labelText: 'Date (YYYY-MM-DD)')),
            TextField(controller: reasonCtrl, decoration: const InputDecoration(labelText: 'Reason & Exact Times')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              await context.read<AuthProvider>().api.post('/attendance/corrections', {
                'requestDate': dateCtrl.text,
                'reason': reasonCtrl.text,
              });
              if (ctx.mounted) Navigator.pop(ctx);
              setState(() => _statusMsg = 'Correction request submitted.');
            },
            child: const Text('Submit'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final rec = _today?['record'];
    final checkedIn = rec?['checkInAt'] != null;
    final checkedOut = rec?['checkOutAt'] != null;
    final onBreak = rec?['currentBreakStart'] != null;

    return Scaffold(
      appBar: AppBar(title: const Text('Attendance')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_statusMsg != null)
                    Card(
                      color: Colors.blue.shade50,
                      child: Padding(padding: const EdgeInsets.all(12), child: Text(_statusMsg!)),
                    ),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Today (${_today?['date'] ?? ''} IST)', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                          const SizedBox(height: 6),
                          Text('Office Geofence: ${_today?['officeGeofence']?['officeName'] ?? 'AI7 HQ'} (${_today?['officeGeofence']?['radiusMeters'] ?? 300}m)',
                              style: const TextStyle(fontSize: 12, color: Colors.grey)),
                          const SizedBox(height: 14),
                          Row(
                            children: [
                              if (!checkedIn)
                                Expanded(
                                  child: FilledButton.icon(
                                    onPressed: _checkIn,
                                    icon: const Icon(Icons.login),
                                    label: const Text('Check In'),
                                    style: FilledButton.styleFrom(backgroundColor: TaskTheme.successGreen),
                                  ),
                                ),
                              if (checkedIn && !checkedOut) ...[
                                Expanded(
                                  child: OutlinedButton.icon(
                                    onPressed: () => _toggleBreak(onBreak),
                                    icon: Icon(onBreak ? Icons.play_arrow : Icons.free_breakfast),
                                    label: Text(onBreak ? 'End Break' : 'Start Break'),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: FilledButton.icon(
                                    onPressed: _checkOut,
                                    icon: const Icon(Icons.logout),
                                    label: const Text('Check Out'),
                                    style: FilledButton.styleFrom(backgroundColor: TaskTheme.deepNavy),
                                  ),
                                ),
                              ],
                              if (checkedOut)
                                Text('Completed today (${rec['totalWorkMinutes']}m worked)',
                                    style: const TextStyle(color: TaskTheme.successGreen, fontWeight: FontWeight.bold)),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(child: OutlinedButton(onPressed: _openLeaveDialog, child: const Text('Leave Request'))),
                      const SizedBox(width: 8),
                      Expanded(child: OutlinedButton(onPressed: _openCorrectionDialog, child: const Text('Correction Request'))),
                    ],
                  ),
                  const SizedBox(height: 14),
                  if (_summary != null)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Monthly Summary (${_summary!['month']})', style: const TextStyle(fontWeight: FontWeight.bold)),
                            const SizedBox(height: 6),
                            Text('Present: ${_summary!['presentDays']} • Late: ${_summary!['lateDays']} • Half-day: ${_summary!['halfDays']} • Leave: ${_summary!['leaveDays']}'),
                            Text('Total Work Hours: ${_summary!['totalWorkHours']}h • Break: ${_summary!['totalBreakMinutes']}m'),
                          ],
                        ),
                      ),
                    ),
                  const SizedBox(height: 14),
                  const Text('Attendance History', style: TextStyle(fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  ..._history.take(20).map((h) => Card(
                        child: ListTile(
                          title: Text((h['attendanceDate'] ?? '').toString().substring(0, 10)),
                          subtitle: Text('Work: ${h['totalWorkMinutes']}m • Break: ${h['totalBreakMinutes']}m'),
                          trailing: Chip(label: Text(h['status'] ?? '')),
                        ),
                      )),
                ],
              ),
      ),
    );
  }
}
