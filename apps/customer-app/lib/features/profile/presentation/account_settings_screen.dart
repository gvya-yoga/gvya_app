import 'package:flutter/material.dart';

import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'account_deletion_screen.dart';

class AccountSettingsScreen extends StatefulWidget {
  const AccountSettingsScreen({
    super.key,
    required this.store,
    required this.onSignOut,
  });

  final CustomerSessionStore store;
  final Future<void> Function() onSignOut;

  @override
  State<AccountSettingsScreen> createState() => _AccountSettingsScreenState();
}

class _AccountSettingsScreenState extends State<AccountSettingsScreen> {
  bool _updatingTz = false;

  Future<void> _toggleTimezone() async {
    final current =
        widget.store.profile?.preferredDisplayTimezone ?? 'Asia/Kolkata';
    final next = current == 'Asia/Kolkata' ? 'UTC' : 'Asia/Kolkata';
    setState(() => _updatingTz = true);
    try {
      await widget.store.updateProfile(preferredDisplayTimezone: next);
    } finally {
      if (mounted) setState(() => _updatingTz = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.store,
      builder: (_, _) {
        final profile = widget.store.profile;
        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            title: Text(
              'Account Settings',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
          ),
          body: ListView(
            padding: const EdgeInsets.all(GvyaSpacing.lg),
            children: [
              GvyaSurfaceCard(
                hasShadow: true,
                padding: EdgeInsets.zero,
                child: Material(
                  color: Colors.transparent,
                  child: Column(
                    children: [
                      ListTile(
                        title: Text(
                          'Display Timezone',
                          style: GvyaTypography.sans(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        subtitle: Text(
                          profile?.preferredDisplayTimezone ??
                              widget.store.academyConfig?.timezone ??
                              'Asia/Kolkata',
                          style: GvyaTypography.sans(
                            fontSize: 13,
                            color: GvyaColors.textSecondary,
                          ),
                        ),
                        trailing: _updatingTz
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(Icons.chevron_right_rounded),
                        onTap: _updatingTz ? null : _toggleTimezone,
                      ),
                      const Divider(height: 1),
                      ListTile(
                        title: Text(
                          'Delete Account',
                          style: GvyaTypography.sans(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: GvyaColors.liveStreamRed,
                          ),
                        ),
                        subtitle: Text(
                          'Review deletion request policy',
                          style: GvyaTypography.sans(
                            fontSize: 13,
                            color: GvyaColors.textSecondary,
                          ),
                        ),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute<void>(
                              builder: (_) => const AccountDeletionScreen(),
                            ),
                          );
                        },
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              OutlinedButton(
                onPressed: () async {
                  Navigator.pop(context);
                  await widget.onSignOut();
                },
                style: OutlinedButton.styleFrom(
                  foregroundColor: GvyaColors.liveStreamRed,
                  side: const BorderSide(color: GvyaColors.liveStreamRed),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: const RoundedRectangleBorder(
                    borderRadius: GvyaRadii.buttonRadius,
                  ),
                ),
                child: const Text('Sign Out'),
              ),
            ],
          ),
        );
      },
    );
  }
}
