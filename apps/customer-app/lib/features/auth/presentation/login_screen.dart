import 'package:flutter/material.dart';

import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../state/auth_controller.dart';
import 'forgot_password_screen.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.controller,
  });

  final AuthController controller;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;

  @override
  void initState() {
    super.initState();
    widget.controller.clearStatus();
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final ok = await widget.controller.signIn(
      email: _emailController.text.trim(),
      password: _passwordController.text,
    );
    if (!mounted) return;
    if (ok) {
      Navigator.popUntil(context, (route) => route.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text('Sign In', style: GvyaTypography.serifTitle(fontSize: 22)),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(GvyaSpacing.lg),
          child: Form(
            key: _formKey,
            child: ListenableBuilder(
              listenable: widget.controller,
              builder: (_, _) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Welcome Back',
                    style: GvyaTypography.serifDisplay(fontSize: 28),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Sign in to view your schedule, memberships, and bookings.',
                    style: GvyaTypography.sans(
                      fontSize: 14,
                      color: GvyaColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 24),
                  TextFormField(
                    controller: _emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(
                      labelText: 'Email Address',
                      border: OutlineInputBorder(),
                      filled: true,
                      fillColor: GvyaColors.surface,
                    ),
                    validator: (value) {
                      final v = value?.trim() ?? '';
                      if (v.isEmpty || !v.contains('@')) {
                        return 'Enter a valid email address';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _passwordController,
                    obscureText: _obscurePassword,
                    decoration: InputDecoration(
                      labelText: 'Password',
                      border: const OutlineInputBorder(),
                      filled: true,
                      fillColor: GvyaColors.surface,
                      suffixIcon: IconButton(
                        onPressed: () => setState(
                          () => _obscurePassword = !_obscurePassword,
                        ),
                        icon: Icon(
                          _obscurePassword
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined,
                        ),
                      ),
                    ),
                    validator: (value) {
                      if ((value ?? '').length < 6) {
                        return 'Password must be at least 6 characters';
                      }
                      return null;
                    },
                  ),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute<void>(
                            builder: (_) => ForgotPasswordScreen(
                              controller: widget.controller,
                            ),
                          ),
                        );
                      },
                      child: Text(
                        'Forgot password?',
                        style: GvyaTypography.sans(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w600,
                          color: GvyaColors.primary,
                        ),
                      ),
                    ),
                  ),
                  if (widget.controller.errorMessage != null) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFBE9E9),
                        borderRadius: GvyaRadii.cardRadius,
                        border: Border.all(
                          color: GvyaColors.liveStreamRed.withValues(alpha: 0.35),
                        ),
                      ),
                      child: Text(
                        widget.controller.errorMessage!,
                        style: GvyaTypography.sans(
                          fontSize: 13,
                          color: GvyaColors.liveStreamRed,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                  FilledButton(
                    onPressed: widget.controller.isSubmitting ? null : _submit,
                    style: FilledButton.styleFrom(
                      backgroundColor: GvyaColors.primary,
                      padding: const EdgeInsets.symmetric(vertical: 15),
                      shape: const RoundedRectangleBorder(
                        borderRadius: GvyaRadii.buttonRadius,
                      ),
                    ),
                    child: widget.controller.isSubmitting
                        ? const SizedBox(
                            height: 20,
                            width: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text('Sign In'),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        'New to GVYA?',
                        style: GvyaTypography.sans(
                          fontSize: 14,
                          color: GvyaColors.textSecondary,
                        ),
                      ),
                      TextButton(
                        onPressed: () {
                          Navigator.pushReplacement(
                            context,
                            MaterialPageRoute<void>(
                              builder: (_) =>
                                  RegisterScreen(controller: widget.controller),
                            ),
                          );
                        },
                        child: Text(
                          'Create Account',
                          style: GvyaTypography.sans(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: GvyaColors.primary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
