import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

import '../../../core/models/api_models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/services/live_meeting_launcher.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';

class InstructorSessionManageScreen extends StatefulWidget {
  const InstructorSessionManageScreen({
    super.key,
    required this.session,
    required this.store,
  });

  final ApiInstructorOnlineSession session;
  final CustomerSessionStore store;

  @override
  State<InstructorSessionManageScreen> createState() =>
      _InstructorSessionManageScreenState();
}

class _InstructorSessionManageScreenState
    extends State<InstructorSessionManageScreen> {
  final Uuid _uuid = const Uuid();
  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _statusNote;
  ApiRoomParticipantsSummary? _summary;

  @override
  void initState() {
    super.initState();
    _loadParticipants();
  }

  Future<void> _loadParticipants() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final summary = await widget.store.services.liveClasses
          .getRoomParticipants(widget.session.sessionId);
      if (mounted) {
        setState(() {
          _summary = summary;
          _loading = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Unable to load participants and attendance.';
          _loading = false;
        });
      }
    }
  }

  Future<void> _hostClass() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
      _statusNote = 'Opening live room and requesting host credentials...';
    });

    try {
      final credentials = await widget.store.services.liveClasses
          .requestInstructorHostToken(widget.session.sessionId);

      final result = await widget.store.services.meetingLauncher.joinMeeting(
        credentials: credentials,
        userEmail: widget.store.profile?.email,
        onConferenceJoined: () {
          widget.store.reportLiveEventSafely(
            sessionId: widget.session.sessionId,
            eventType: 'JOINED',
            clientEventId: _uuid.v4(),
          );
          if (mounted) {
            setState(() => _statusNote = 'Hosting live class as moderator.');
          }
        },
        onConferenceTerminated: (_) {
          widget.store.reportLiveEventSafely(
            sessionId: widget.session.sessionId,
            eventType: 'LEFT',
            clientEventId: _uuid.v4(),
          );
          if (mounted) _loadParticipants();
        },
      );

      if (!mounted) return;
      if (result.outcome == LiveMeetingLaunchOutcome.unsupportedPlatform ||
          result.outcome == LiveMeetingLaunchOutcome.failed) {
        setState(() {
          _statusNote = null;
          _error = result.errorMessage;
        });
      } else {
        await _loadParticipants();
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _statusNote = null;
          _error = e.message;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _endClass() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('End Live Class?'),
        content: const Text(
          'This closes the room and records leave times for active participant sessions.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(
              backgroundColor: GvyaColors.liveStreamRed,
            ),
            child: const Text('End Class'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.store.services.liveClasses
          .endLiveSession(widget.session.sessionId);
      if (mounted) {
        setState(() => _statusNote = 'Live class ended.');
        await _loadParticipants();
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final status = _summary?.liveRoomStatus ?? widget.session.liveRoomStatus;

    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        backgroundColor: GvyaColors.background,
        title: Text(
          'Host & Attendance',
          style: GvyaTypography.serifTitle(fontSize: 21),
        ),
      ),
      body: RefreshIndicator(
        color: GvyaColors.primary,
        onRefresh: _loadParticipants,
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
              Text(
                widget.session.title,
                style: GvyaTypography.serifDisplay(fontSize: 24),
              ),
              const SizedBox(height: 6),
              Text(
                '${widget.session.localDateLabel} • ${widget.session.localTimeLabel}',
                style: GvyaTypography.sans(
                  fontSize: 13.5,
                  color: GvyaColors.textSecondary,
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  GvyaStatusPill(
                    label: status,
                    backgroundColor: status == 'OPEN'
                        ? GvyaColors.liveStreamRed
                        : GvyaColors.primarySoft,
                    textColor:
                        status == 'OPEN' ? Colors.white : GvyaColors.primary,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ],
              ),
              if (_statusNote != null) ...[
                const SizedBox(height: 14),
                GvyaSurfaceCard(
                  color: GvyaColors.primarySoft,
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    _statusNote!,
                    style: GvyaTypography.sans(
                      fontSize: 13,
                      color: GvyaColors.primaryDark,
                    ),
                  ),
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 14),
                GvyaSurfaceCard(
                  borderColor: GvyaColors.liveStreamRed,
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    _error!,
                    style: GvyaTypography.sans(
                      fontSize: 13,
                      color: GvyaColors.liveStreamRed,
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 18),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: _busy ? null : _hostClass,
                      style: FilledButton.styleFrom(
                        backgroundColor: GvyaColors.primary,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: const RoundedRectangleBorder(
                          borderRadius: GvyaRadii.buttonRadius,
                        ),
                      ),
                      icon: const Icon(Icons.videocam_rounded, size: 19),
                      label: Text(
                        status == 'OPEN' ? 'Rejoin as Host' : 'Start / Host',
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  OutlinedButton(
                    onPressed: (_busy || status == 'ENDED') ? null : _endClass,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: GvyaColors.liveStreamRed,
                      side: const BorderSide(color: GvyaColors.liveStreamRed),
                      padding: const EdgeInsets.symmetric(
                        vertical: 14,
                        horizontal: 16,
                      ),
                      shape: const RoundedRectangleBorder(
                        borderRadius: GvyaRadii.buttonRadius,
                      ),
                    ),
                    child: const Text('End'),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              Text(
                'Participants & Attendance',
                style: GvyaTypography.serifTitle(fontSize: 19),
              ),
              const SizedBox(height: 12),
              if (_loading)
                const GvyaLoadingStateCard(label: 'Loading attendance...')
              else if (_summary != null) ...[
                GvyaSurfaceCard(
                  color: GvyaColors.surfaceCream,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceAround,
                    children: [
                      _Metric('Booked', '${_summary!.bookedCount}'),
                      _Metric('Joined', '${_summary!.uniqueParticipantCount}'),
                      _Metric('Present', '${_summary!.presentCount}'),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  _summary!.attendanceVerificationNote,
                  style: GvyaTypography.sans(
                    fontSize: 12,
                    color: GvyaColors.textSecondary,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 14),
                if (_summary!.participants.isEmpty)
                  const GvyaEmptyStateCard(
                    icon: Icons.people_outline_rounded,
                    title: 'No participants joined yet',
                    subtitle:
                        'Unique attendees and reconnect durations appear here once participants join.',
                  )
                else
                  ..._summary!.participants.map(
                    (p) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: GvyaSurfaceCard(
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    p.fullName,
                                    style: GvyaTypography.sans(
                                      fontSize: 14.5,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${p.role} • ${p.joinCount} join(s) • ${p.durationLabel}',
                                    style: GvyaTypography.sans(
                                      fontSize: 12.5,
                                      color: GvyaColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            GvyaStatusPill(
                              label: p.attendanceStatus ??
                                  (p.isCurrentlyActive ? 'LIVE' : 'LOGGED'),
                              backgroundColor: GvyaColors.surfaceCream,
                              borderColor: GvyaColors.border,
                              textColor: GvyaColors.primaryDark,
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  const _Metric(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: GvyaTypography.serifTitle(fontSize: 22),
        ),
        const SizedBox(height: 2),
        Text(
          label,
          style: GvyaTypography.sans(
            fontSize: 12.5,
            color: GvyaColors.textSecondary,
          ),
        ),
      ],
    );
  }
}
