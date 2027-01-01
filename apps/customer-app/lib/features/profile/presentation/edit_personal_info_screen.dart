import 'package:flutter/material.dart';

import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_state_views.dart';

class EditPersonalInfoScreen extends StatefulWidget {
  const EditPersonalInfoScreen({
    super.key,
    required this.store,
  });

  final CustomerSessionStore store;

  @override
  State<EditPersonalInfoScreen> createState() => _EditPersonalInfoScreenState();
}

class _EditPersonalInfoScreenState extends State<EditPersonalInfoScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _phoneController;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _nameController =
        TextEditingController(text: widget.store.profile?.fullName ?? '');
    _phoneController =
        TextEditingController(text: widget.store.profile?.phone ?? '');
  }

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.store.updateProfile(
        fullName: _nameController.text,
        phone: _phoneController.text.trim().isEmpty
            ? null
            : _phoneController.text,
      );
      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile updated.')),
      );
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Failed to save changes. Please try again.');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = widget.store.profile;
    if (profile == null) {
      return Scaffold(
        backgroundColor: GvyaColors.background,
        appBar: AppBar(title: const Text('Personal Information')),
        body: const Center(child: GvyaLoadingStateCard()),
      );
    }

    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text(
          'Personal Information',
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(GvyaSpacing.lg),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextFormField(
                controller: _nameController,
                decoration: const InputDecoration(
                  labelText: 'Full Name',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: GvyaColors.surface,
                ),
                validator: (v) =>
                    (v?.trim().isEmpty ?? true) ? 'Full name is required' : null,
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _phoneController,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'Phone Number',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: GvyaColors.surface,
                ),
              ),
              const SizedBox(height: 14),
              TextFormField(
                initialValue: profile.email ?? '',
                readOnly: true,
                decoration: const InputDecoration(
                  labelText: 'Email Address (read-only)',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: GvyaColors.surfaceCream,
                ),
              ),
              const SizedBox(height: 14),
              TextFormField(
                initialValue: profile.role,
                readOnly: true,
                decoration: const InputDecoration(
                  labelText: 'Account Role (managed by GVYA)',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: GvyaColors.surfaceCream,
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _error!,
                  style: GvyaTypography.sans(
                    fontSize: 13,
                    color: GvyaColors.liveStreamRed,
                  ),
                ),
              ],
              const SizedBox(height: 22),
              FilledButton(
                onPressed: _saving ? null : _save,
                style: FilledButton.styleFrom(
                  backgroundColor: GvyaColors.primary,
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: const RoundedRectangleBorder(
                    borderRadius: GvyaRadii.buttonRadius,
                  ),
                ),
                child: _saving
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('Save Changes'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
