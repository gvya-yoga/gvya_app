import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_surface_card.dart';

class BookingCancellationScreen extends StatefulWidget {
  const BookingCancellationScreen({
    super.key,
    required this.booking,
    required this.store,
  });

  final ApiBooking booking;
  final CustomerSessionStore store;

  @override
  State<BookingCancellationScreen> createState() =>
      _BookingCancellationScreenState();
}

class _BookingCancellationScreenState extends State<BookingCancellationScreen> {
  static const List<String> _reasons = [
    'Schedule conflict',
    'Feeling unwell / resting',
    'Travel or personal commitment',
    'Booked by mistake',
  ];

  String _selectedReason = _reasons.first;
  final _notesController = TextEditingController();
  bool _submitting = false;
  String? _errorMessage;

  @override
  void dispose() {
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _errorMessage = null;
    });
    final reason = _notesController.text.trim().isNotEmpty
        ? _notesController.text.trim()
        : _selectedReason;

    try {
      await widget.store.cancelBooking(
        bookingId: widget.booking.id,
        reason: reason,
      );
      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Booking cancelled.')),
      );
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _errorMessage = e.message);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _errorMessage = 'Cancellation failed. Please try again.');
      }
    } finally {
      if (mounted) {
        setState(() => _submitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        title: Text(
          'Cancel Booking',
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(GvyaSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            GvyaSurfaceCard(
              child: Text(
                widget.booking.sessionTitle ?? 'Yoga Session',
                style: GvyaTypography.serifTitle(fontSize: 19),
              ),
            ),
            const SizedBox(height: 18),
            Text(
              'Reason for cancellation',
              style: GvyaTypography.sans(
                fontSize: 15,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 10),
            GvyaSurfaceCard(
              padding: EdgeInsets.zero,
              child: Material(
                color: Colors.transparent,
                child: Column(
                  children: _reasons.map((reason) {
                    final selected = _selectedReason == reason;
                    return ListTile(
                      title: Text(
                        reason,
                        style: GvyaTypography.sans(fontSize: 14),
                      ),
                      trailing: Icon(
                        selected
                            ? Icons.radio_button_checked
                            : Icons.radio_button_off,
                        color: selected
                            ? GvyaColors.primary
                            : GvyaColors.textMuted,
                      ),
                      onTap: () => setState(() => _selectedReason = reason),
                    );
                  }).toList(),
                ),
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _notesController,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Optional notes',
                border: OutlineInputBorder(),
                filled: true,
                fillColor: GvyaColors.surface,
              ),
            ),
            const SizedBox(height: 14),
            GvyaSurfaceCard(
              color: GvyaColors.surfaceCream,
              child: Text(
                'Policy note: Exact cancellation cutoff and credit restoration rules remain pending final GVYA confirmation.',
                style: GvyaTypography.sans(
                  fontSize: 12.5,
                  color: GvyaColors.textSecondary,
                  height: 1.45,
                ),
              ),
            ),
            if (_errorMessage != null) ...[
              const SizedBox(height: 14),
              Text(
                _errorMessage!,
                style: GvyaTypography.sans(
                  fontSize: 13,
                  color: GvyaColors.liveStreamRed,
                ),
              ),
            ],
          ],
        ),
      ),
      bottomNavigationBar: Container(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
        decoration: const BoxDecoration(
          color: GvyaColors.surface,
          border: Border(top: BorderSide(color: GvyaColors.border)),
        ),
        child: SafeArea(
          top: false,
          child: FilledButton(
            onPressed: _submitting ? null : _submit,
            style: FilledButton.styleFrom(
              backgroundColor: GvyaColors.liveStreamRed,
              padding: const EdgeInsets.symmetric(vertical: 15),
              shape: const RoundedRectangleBorder(
                borderRadius: GvyaRadii.buttonRadius,
              ),
            ),
            child: _submitting
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text('Confirm Cancellation'),
          ),
        ),
      ),
    );
  }
}
