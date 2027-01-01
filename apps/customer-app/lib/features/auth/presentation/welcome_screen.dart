import 'package:flutter/material.dart';

import '../../../core/repositories/auth_service.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import '../state/auth_controller.dart';
import 'login_screen.dart';
import 'register_screen.dart';

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({
    super.key,
    required this.authGateway,
  });

  final AuthGateway authGateway;

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  late final AuthController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AuthController(authGateway: widget.authGateway);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(GvyaSpacing.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              Center(
                child: Container(
                  width: 72,
                  height: 72,
                  decoration: BoxDecoration(
                    color: GvyaColors.surfaceCream,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(color: GvyaColors.primary, width: 1.5),
                  ),
                  alignment: Alignment.center,
                  child: const Icon(
                    Icons.spa_rounded,
                    size: 34,
                    color: GvyaColors.primary,
                  ),
                ),
              ),
              const SizedBox(height: 24),
              Text(
                'Guinness Vijay\nYoga Academy',
                textAlign: TextAlign.center,
                style: GvyaTypography.serifDisplay(fontSize: 32, height: 1.15),
              ),
              const SizedBox(height: 12),
              Text(
                'Mindful breathing, alignment, and holistic movement — live online and in-studio.',
                textAlign: TextAlign.center,
                style: GvyaTypography.sans(
                  fontSize: 15,
                  color: GvyaColors.textSecondary,
                  height: 1.45,
                ),
              ),
              const SizedBox(height: 28),
              GvyaSurfaceCard(
                color: GvyaColors.surfaceCream,
                borderColor: GvyaColors.border,
                padding: const EdgeInsets.all(14),
                child: Text(
                  'Sign in securely with your GVYA account to view schedules, memberships, and bookings.',
                  textAlign: TextAlign.center,
                  style: GvyaTypography.sans(
                    fontSize: 12.5,
                    color: GvyaColors.textSecondary,
                  ),
                ),
              ),
              const Spacer(),
              FilledButton(
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute<void>(
                      builder: (_) => LoginScreen(controller: _controller),
                    ),
                  );
                },
                style: FilledButton.styleFrom(
                  backgroundColor: GvyaColors.primary,
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: const RoundedRectangleBorder(
                    borderRadius: GvyaRadii.buttonRadius,
                  ),
                ),
                child: Text(
                  'Sign In',
                  style: GvyaTypography.sans(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: Colors.white,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute<void>(
                      builder: (_) => RegisterScreen(controller: _controller),
                    ),
                  );
                },
                style: OutlinedButton.styleFrom(
                  foregroundColor: GvyaColors.primary,
                  side: const BorderSide(color: GvyaColors.primary, width: 1.2),
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: const RoundedRectangleBorder(
                    borderRadius: GvyaRadii.buttonRadius,
                  ),
                ),
                child: Text(
                  'Create Account',
                  style: GvyaTypography.sans(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: GvyaColors.primary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
