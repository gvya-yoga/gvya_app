import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../core/models/api_models.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'recording_player_screen.dart';

class RecordingDetailsScreen extends StatefulWidget {
  const RecordingDetailsScreen({
    super.key,
    required this.recording,
    required this.store,
  });

  final ApiRecording recording;
  final CustomerSessionStore store;

  @override
  State<RecordingDetailsScreen> createState() => _RecordingDetailsScreenState();
}

class _RecordingDetailsScreenState extends State<RecordingDetailsScreen> {
  late ApiRecording _recording;

  @override
  void initState() {
    super.initState();
    _recording = widget.recording;
    _refresh();
  }

  Future<void> _refresh() async {
    try {
      final latest = await widget.store.services.liveClasses
          .getRecordingDetails(_recording.id);
      if (mounted) {
        setState(() => _recording = latest);
      }
    } catch (_) {
      // Keep prior state on silent refresh error.
    }
  }

  @override
  Widget build(BuildContext context) {
    final isExpired = _recording.status == 'EXPIRED';
    final isFailed = _recording.status == 'FAILED';

    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        backgroundColor: GvyaColors.background,
        title: Text(
          'Recording Details',
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
      ),
      body: RefreshIndicator(
        color: GvyaColors.primary,
        onRefresh: _refresh,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(
            GvyaSpacing.lg,
            GvyaSpacing.sm,
            GvyaSpacing.lg,
            GvyaSpacing.xl,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  GvyaStatusPill(
                    label: _recording.status,
                    backgroundColor: (isExpired || isFailed)
                        ? GvyaColors.surface
                        : GvyaColors.primarySoft,
                    borderColor: (isExpired || isFailed)
                        ? GvyaColors.liveStreamRed
                        : GvyaColors.primary.withValues(alpha: 0.25),
                    textColor: (isExpired || isFailed)
                        ? GvyaColors.liveStreamRed
                        : GvyaColors.primary,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                  GvyaStatusPill(
                    label: _recording.level,
                    backgroundColor: GvyaColors.surface,
                    borderColor: GvyaColors.border,
                    textColor: GvyaColors.textSecondary,
                    fontSize: 11,
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Text(
                _recording.title,
                style: GvyaTypography.serifDisplay(fontSize: 26),
              ),
              const SizedBox(height: 6),
              Text(
                '${_recording.sessionTitle} • ${_recording.instructor.fullName}',
                style: GvyaTypography.sans(
                  fontSize: 14,
                  color: GvyaColors.textSecondary,
                ),
              ),
              const SizedBox(height: 18),
              GvyaSurfaceCard(
                hasShadow: true,
                child: Column(
                  children: [
                    _Row(
                      label: 'Recorded',
                      value: _recording.recordedDateLabel,
                    ),
                    const Divider(height: 20),
                    _Row(
                      label: 'Duration',
                      value: _recording.durationLabel,
                    ),
                    if (_recording.expiresAtUtc != null) ...[
                      const Divider(height: 20),
                      _Row(
                        label: isExpired ? 'Expired On' : 'Available Until',
                        value: DateFormat('dd MMM yyyy')
                            .format(_recording.expiresAtUtc!.toLocal()),
                      ),
                    ],
                  ],
                ),
              ),
              if (_recording.description != null &&
                  _recording.description!.trim().isNotEmpty) ...[
                const SizedBox(height: 20),
                Text(
                  'Notes',
                  style: GvyaTypography.serifTitle(fontSize: 19),
                ),
                const SizedBox(height: 8),
                Text(
                  _recording.description!,
                  style: GvyaTypography.sans(
                    fontSize: 14,
                    color: GvyaColors.textSecondary,
                    height: 1.5,
                  ),
                ),
              ],
              if (_recording.unavailableReason != null) ...[
                const SizedBox(height: 18),
                GvyaSurfaceCard(
                  color: GvyaColors.surfaceCream,
                  borderColor: GvyaColors.border,
                  padding: const EdgeInsets.all(14),
                  child: Text(
                    _recording.unavailableReason!,
                    style: GvyaTypography.sans(
                      fontSize: 13.5,
                      color: GvyaColors.textSecondary,
                    ),
                  ),
                ),
              ],
            ],
          ),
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
          child: FilledButton.icon(
            onPressed: _recording.canPlay
                ? () {
                    Navigator.push(
                      context,
                      MaterialPageRoute<void>(
                        builder: (_) => RecordingPlayerScreen(
                          recording: _recording,
                          store: widget.store,
                        ),
                      ),
                    );
                  }
                : null,
            style: FilledButton.styleFrom(
              backgroundColor: GvyaColors.primary,
              padding: const EdgeInsets.symmetric(vertical: 15),
              shape: const RoundedRectangleBorder(
                borderRadius: GvyaRadii.buttonRadius,
              ),
            ),
            icon: Icon(
              _recording.canPlay
                  ? Icons.play_arrow_rounded
                  : Icons.lock_clock_outlined,
            ),
            label: Text(
              _recording.canPlay ? 'Play Recording' : 'Playback Unavailable',
            ),
          ),
        ),
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: GvyaTypography.sans(
            fontSize: 13.5,
            color: GvyaColors.textSecondary,
          ),
        ),
        Text(
          value,
          style: GvyaTypography.sans(
            fontSize: 13.5,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}
