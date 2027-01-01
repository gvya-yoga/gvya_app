import 'package:flutter/material.dart';

import 'core/services/app_services.dart';
import 'core/theme/gvya_theme.dart';
import 'features/auth/presentation/welcome_screen.dart';
import 'features/shell/presentation/main_shell.dart';

class GvyaCustomerApp extends StatefulWidget {
  const GvyaCustomerApp({
    super.key,
    required this.services,
  });

  final AppServices services;

  @override
  State<GvyaCustomerApp> createState() => _GvyaCustomerAppState();
}

class _GvyaCustomerAppState extends State<GvyaCustomerApp> {
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GVYA — Guinness Vijay Yoga Academy',
      debugShowCheckedModeBanner: false,
      theme: GvyaTheme.light(),
      home: StreamBuilder<bool>(
        stream: widget.services.authGateway.authStateChanges,
        initialData: widget.services.authGateway.isSignedIn,
        builder: (context, snapshot) {
          final isSignedIn = snapshot.data ?? false;
          if (!isSignedIn) {
            return WelcomeScreen(authGateway: widget.services.authGateway);
          }
          return MainShell(services: widget.services);
        },
      ),
    );
  }
}
