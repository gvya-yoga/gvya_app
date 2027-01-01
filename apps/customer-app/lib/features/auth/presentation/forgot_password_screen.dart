import 'package:flutter/material.dart';

import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import '../state/auth_controller.dart';

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({
    super.key,
    required this.controller,
  });

  final AuthController controller;

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();

  @override
  void initState() {
    super.initState();
    widget.controller.clearStatus();
  }

  @override
  void dispose() {
    _emailController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    await widget.controller.sendPasswordReset(_emailController.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text(
          'Reset Password',
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(GvyaSpacing.lg),
          child: ListenableBuilder(
            listenable: widget.controller,
            builder: (_, _) {
              if (widget.controller.resetSent) {
                return GvyaSurfaceCard(
                  hasShadow: true,
                  borderRadius: GvyaRadii.largeCardRadius,
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    children: [
                      const Icon(
                        Icons.mark_email_read_outlined,
                        size: 44,
                        color: GvyaColors.primary,
                      ),
                      const SizedBox(height: 14),
                      Text(
                        'Reset Email Sent',
                        style: GvyaTypography.serifTitle(fontSize: 21),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'If an account exists for ${_emailController.text.trim()}, a password reset link has been sent.',
                        textAlign: TextAlign.center,
                        style: GvyaTypography.sans(
                          fontSize: 13.5,
                          color: GvyaColors.textSecondary,
                          height: 1.45,
                        ),
                      ),
                      const SizedBox(height: 20),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton(
                          onPressed: () => Navigator.pop(context),
                          style: FilledButton.styleFrom(
                            backgroundColor: GvyaColors.primary,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: const RoundedRectangleBorder(
                              borderRadius: GvyaRadii.buttonRadius,
                            ),
                          ),
                          child: const Text('Back to Sign In'),
                        ),
                      ),
                    ],
                  ),
                );
              }

              return Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Forgot Your Password?',
                      style: GvyaTypography.serifDisplay(fontSize: 26),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Enter your registered email address to receive a password reset link.',
                      style: GvyaTypography.sans(
                        fontSize: 14,
                        color: GvyaColors.textSecondary,
                        height: 1.4,
                      ),
                    ),
                    const SizedBox(height: 22),
                    TextFormField(
                      controller: _emailController,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                        labelText: 'Email Address',
                        border: OutlineInputBorder(),
                        filled: true,
                        fillColor: GvyaColors.surface,
                      ),
                      validator: (v) => (v == null || !v.contains('@'))
                          ? 'Enter a valid email address'
                          : null,
                    ),
                    if (widget.controller.errorMessage != null) ...[
                      const SizedBox(height: 10),
                      Text(
                        widget.controller.errorMessage!,
                        style: GvyaTypography.sans(
                          fontSize: 13,
                          color: GvyaColors.liveStreamRed,
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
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
                          : const Text('Send Reset Link'),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}
