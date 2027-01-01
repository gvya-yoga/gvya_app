import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

import '../../../core/models/api_models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/services/live_meeting_launcher.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_icon_box.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import '../../classes/presentation/class_details_screen.dart';
import 'recording_details_screen.dart';

class LiveSessionDetailsScreen extends StatefulWidget {
  const LiveSessionDetailsScreen({
    super.key,
    required this.session,
    required this.store,
  });

  final ApiOnlineSession session;
  final CustomerSessionStore store;

  @override
  State<LiveSessionDetailsScreen> createState() =>
      _LiveSessionDetailsScreenState();
}

class _LiveSessionDetailsScreenState extends State<LiveSessionDetailsScreen> {
  final Uuid _uuid = const Uuid();
  late ApiOnlineSession _session;
  bool _joining = false;
  bool _hasJoinedOnce = false;
  bool _inMeeting = false;
  String? _statusMessage;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _session = widget.session;
    _refresh();
  }

  Future<void> _refresh() async {
    try {
      final latest = await widget.store.services.liveClasses
          .getOnlineSessionDetails(_session.sessionId);
      if (mounted) {
        setState(() => _session = latest);
      }
    } catch (_) {
      // Keep previously loaded state on silent refresh failure.
    }
  }

  String _friendlyJoinError(ApiException e) {
    switch (e.code) {
      case 'LIVE_CLASS_UNAVAILABLE':
        return 'The live video server is not configured right now. Please contact GVYA support.';
      case 'LIVE_CLASS_WINDOW_CLOSED':
        return e.message;
      case 'LIVE_CLASS_NOT_BOOKED':
        return 'Please book this class before joining the live room.';
      case 'MEMBERSHIP_INVALID':
        return 'An active membership covering this session is required to join.';
      case 'LIVE_CLASS_ROOM_ENDED':
        return 'This live class has already ended or been cancelled.';
      case 'FORBIDDEN':
        return 'Your account is not authorized to join this live session.';
      default:
        return e.message;
    }
  }

  Future<void> _joinLiveClass() async {
    if (_joining) return;
    setState(() {
      _joining = true;
      _errorMessage = null;
      _statusMessage = 'Verifying booking and requesting secure room access...';
    });

    try {
      final credentials = await widget.store.services.liveClasses
          .requestCustomerJoinToken(_session.sessionId);

      if (!mounted) return;
      setState(() {
        _statusMessage = 'Connecting to live video room...';
      });

      final result = await widget.store.services.meetingLauncher.joinMeeting(
        credentials: credentials,
        userEmail: widget.store.profile?.email,
        onConferenceJoined: () {
          final eventType = _hasJoinedOnce ? 'REJOINED' : 'JOINED';
          _hasJoinedOnce = true;
          if (mounted) {
            setState(() {
              _inMeeting = true;
              _statusMessage = 'Connected to live session.';
              _errorMessage = null;
            });
          }
          widget.store.reportLiveEventSafely(
            sessionId: _session.sessionId,
            eventType: eventType,
            clientEventId: _uuid.v4(),
          );
        },
        onConferenceTerminated: (error) {
          widget.store.reportLiveEventSafely(
            sessionId: _session.sessionId,
            eventType: 'LEFT',
            clientEventId: _uuid.v4(),
          );
          if (mounted) {
            setState(() {
              _inMeeting = false;
              _statusMessage = error == null
                  ? 'You left the live class. You can rejoin while the window is open.'
                  : null;
              _errorMessage = error == null
                  ? null
                  : 'Disconnected from the live room. Tap Rejoin Live Class to reconnect.';
            });
          }
        },
        onReadyToClose: () {
          if (mounted) {
            setState(() => _inMeeting = false);
          }
        },
      );

      if (!mounted) return;
      if (result.outcome == LiveMeetingLaunchOutcome.unsupportedPlatform ||
          result.outcome == LiveMeetingLaunchOutcome.failed) {
        setState(() {
          _statusMessage = null;
          _errorMessage = result.errorMessage ??
              'Unable to launch the live video room.';
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _statusMessage = null;
          _errorMessage = _friendlyJoinError(e);
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _statusMessage = null;
          _errorMessage =
              'Unable to connect to GVYA servers. Check your internet and try again.';
        });
      }
    } finally {
      if (mounted) {
        setState(() => _joining = false);
      }
    }
  }

  Future<void> _openBookingScreen() async {
    try {
      final fullSession =
          await widget.store.fetchSessionDetails(_session.sessionId);
      if (!mounted) return;
      await Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) => ClassDetailsScreen(
            session: fullSession,
            store: widget.store,
          ),
        ),
      );
      if (mounted) {
        await _refresh();
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Unable to open booking details.')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final matchingRecordings = widget.store.recordings
        .where((r) => r.sessionId == _session.sessionId)
        .toList();

    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        backgroundColor: GvyaColors.background,
        title: Text(
          'Live Session',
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
                    label: _session.isLiveNow
                        ? 'LIVE NOW'
                        : _session.liveRoomStatus,
                    backgroundColor: _session.isLiveNow
                        ? GvyaColors.liveStreamRed
                        : GvyaColors.primarySoft,
                    textColor:
                        _session.isLiveNow ? Colors.white : GvyaColors.primary,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.6,
                  ),
                  GvyaStatusPill(
                    label: _session.isBooked ? 'BOOKED' : 'NOT BOOKED',
                    backgroundColor: GvyaColors.surface,
                    borderColor: GvyaColors.border,
                    textColor: _session.isBooked
                        ? GvyaColors.primaryDark
                        : GvyaColors.textSecondary,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                  if (_session.recordingEnabled)
                    const GvyaStatusPill(
                      label: 'RECORDING ENABLED',
                      backgroundColor: GvyaColors.surfaceCream,
                      borderColor: GvyaColors.border,
                      textColor: GvyaColors.textSecondary,
                      fontSize: 11,
                    ),
                ],
              ),
              const SizedBox(height: 16),
              Text(
                _session.title,
                style: GvyaTypography.serifDisplay(fontSize: 26),
              ),
              const SizedBox(height: 16),
              GvyaSurfaceCard(
                hasShadow: true,
                child: Column(
                  children: [
                    _InfoRow(
                      icon: Icons.calendar_today_outlined,
                      label: 'Date',
                      value: _session.localDateLabel,
                    ),
                    const Divider(height: 20),
                    _InfoRow(
                      icon: Icons.schedule_rounded,
                      label: 'Time & Duration',
                      value:
                          '${_session.localTimeLabel} • ${_session.durationMinutes} min',
                    ),
                    const Divider(height: 20),
                    _InfoRow(
                      icon: Icons.login_rounded,
                      label: 'Join Window',
                      value:
                          'Opens ${_session.joinWindow.openMinutesBefore} min before start',
                    ),
                    const Divider(height: 20),
                    _InfoRow(
                      icon: Icons.groups_outlined,
                      label: 'Participants',
                      value:
                          '${_session.bookedCount} / ${_session.capacity} booked',
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              Text(
                'Instructor',
                style: GvyaTypography.serifTitle(fontSize: 19),
              ),
              const SizedBox(height: 10),
              GvyaSurfaceCard(
                color: GvyaColors.surfaceCream,
                child: Row(
                  children: [
                    const GvyaIconBox(
                      icon: Icons.person_outline_rounded,
                      size: 44,
                      iconSize: 22,
                      backgroundColor: GvyaColors.surfaceBlush,
                      circular: true,
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Text(
                        _session.instructor.fullName,
                        style: GvyaTypography.sans(
                          fontSize: 15.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              if (_session.description != null &&
                  _session.description!.trim().isNotEmpty) ...[
                const SizedBox(height: 20),
                Text(
                  'About This Session',
                  style: GvyaTypography.serifTitle(fontSize: 19),
                ),
                const SizedBox(height: 8),
                Text(
                  _session.description!,
                  style: GvyaTypography.sans(
                    fontSize: 14,
                    color: GvyaColors.textSecondary,
                    height: 1.5,
                  ),
                ),
              ],
              if (_session.recordingEnabled) ...[
                const SizedBox(height: 18),
                GvyaSurfaceCard(
                  color: GvyaColors.surfaceCream,
                  borderColor: GvyaColors.border,
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(
                        Icons.fiber_manual_record_rounded,
                        size: 16,
                        color: GvyaColors.liveStreamRed,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          _session.recordingConsentNotice ??
                              'This session may be recorded by GVYA for authorized playback by enrolled members. Your microphone joins muted by default.',
                          style: GvyaTypography.sans(
                            fontSize: 12.5,
                            color: GvyaColors.textSecondary,
                            height: 1.4,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              if (_session.ineligibilityReason != null) ...[
                const SizedBox(height: 18),
                GvyaSurfaceCard(
                  color: GvyaColors.surface,
                  borderColor: GvyaColors.border,
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.info_outline_rounded,
                        size: 18,
                        color: GvyaColors.primary,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          _session.ineligibilityReason!,
                          style: GvyaTypography.sans(
                            fontSize: 13,
                            color: GvyaColors.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              if (_statusMessage != null) ...[
                const SizedBox(height: 14),
                GvyaSurfaceCard(
                  color: GvyaColors.primarySoft,
                  borderColor: GvyaColors.primary.withValues(alpha: 0.3),
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    _statusMessage!,
                    style: GvyaTypography.sans(
                      fontSize: 13,
                      color: GvyaColors.primaryDark,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
              if (_errorMessage != null) ...[
                const SizedBox(height: 14),
                GvyaSurfaceCard(
                  color: GvyaColors.surface,
                  borderColor: GvyaColors.liveStreamRed,
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    _errorMessage!,
                    style: GvyaTypography.sans(
                      fontSize: 13,
                      color: GvyaColors.liveStreamRed,
                    ),
                  ),
                ),
              ],
              if (matchingRecordings.isNotEmpty) ...[
                const SizedBox(height: 22),
                Text(
                  'Session Recordings',
                  style: GvyaTypography.serifTitle(fontSize: 19),
                ),
                const SizedBox(height: 10),
                ...matchingRecordings.map(
                  (rec) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: GvyaSurfaceCard(
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute<void>(
                            builder: (_) => RecordingDetailsScreen(
                              recording: rec,
                              store: widget.store,
                            ),
                          ),
                        );
                      },
                      child: Row(
                        children: [
                          const GvyaIconBox(
                            icon: Icons.play_circle_outline_rounded,
                            size: 40,
                            iconSize: 22,
                            backgroundColor: GvyaColors.surfaceCream,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  rec.title,
                                  style: GvyaTypography.sans(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  '${rec.status} • ${rec.durationLabel}',
                                  style: GvyaTypography.sans(
                                    fontSize: 12.5,
                                    color: GvyaColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const Icon(
                            Icons.chevron_right_rounded,
                            color: GvyaColors.textMuted,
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
      bottomNavigationBar: Container(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
        decoration: const BoxDecoration(
          color: GvyaColors.surface,
          border: Border(top: BorderSide(color: GvyaColors.border)),
        ),
        child: SafeArea(
          top: false,
          child: !_session.isBooked
              ? FilledButton(
                  onPressed: _openBookingScreen,
                  style: FilledButton.styleFrom(
                    backgroundColor: GvyaColors.primary,
                    padding: const EdgeInsets.symmetric(vertical: 15),
                    shape: const RoundedRectangleBorder(
                      borderRadius: GvyaRadii.buttonRadius,
                    ),
                  ),
                  child: const Text('View Class & Book'),
                )
              : FilledButton.icon(
                  onPressed: (_joining || !_session.canJoin)
                      ? null
                      : _joinLiveClass,
                  style: FilledButton.styleFrom(
                    backgroundColor: GvyaColors.primary,
                    padding: const EdgeInsets.symmetric(vertical: 15),
                    shape: const RoundedRectangleBorder(
                      borderRadius: GvyaRadii.buttonRadius,
                    ),
                  ),
                  icon: _joining
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.videocam_rounded, size: 19),
                  label: Text(
                    _joining
                        ? 'Authorizing...'
                        : _inMeeting
                            ? 'In Live Session'
                            : _hasJoinedOnce
                                ? 'Rejoin Live Class'
                                : 'Join Live Class',
                  ),
                ),
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 18, color: GvyaColors.primary),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            label,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.right,
            style: GvyaTypography.sans(
              fontSize: 13.5,
              fontWeight: FontWeight.w600,
              color: GvyaColors.textPrimary,
            ),
          ),
        ),
      ],
    );
  }
}
