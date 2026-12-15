import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'core/auth_provider.dart';
import 'core/theme.dart';
import 'features/auth/login_screen.dart';
import 'features/home/main_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: const TaskByAi7App(),
    ),
  );
}

class TaskByAi7App extends StatelessWidget {
  const TaskByAi7App({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    return MaterialApp(
      title: 'TASK by AI7',
      debugShowCheckedModeBanner: false,
      theme: TaskTheme.light(),
      darkTheme: TaskTheme.dark(),
      themeMode: auth.darkMode ? ThemeMode.dark : ThemeMode.light,
      home: auth.loading
          ? const Scaffold(body: Center(child: CircularProgressIndicator()))
          : auth.user == null
              ? const LoginScreen()
              : const MainShell(),
    );
  }
}
