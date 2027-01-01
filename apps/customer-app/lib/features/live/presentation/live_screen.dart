import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_icon_box.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'live_session_details_screen.dart';
import 'recording_details_screen.dart';

class LiveScreen extends StatefulWidget {
  const LiveScreen({
    super.key,
    required this.store,
    required this.onBrowseSchedule,
  });

  final CustomerSessionStore store;
  final VoidCallback onBrowseSchedule;

  @override
  State<LiveScreen> createState() => _LiveScreenState();
}

class _LiveScreenState extends State<LiveScreen> {
  int _selectedTab = 0; // 0 = Live Classes, 1 = Recordings

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.store,
      builder: (context, _) {
        final onlineSessions = widget.store.onlineSessions;
        final recordings = widget.store.recordings;
        final liveNow = onlineSessions.where((s) => s.isLiveNow).toList();
        final upcoming = onlineSessions.where((s) => !s.isLiveNow).toList();

        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            backgroundColor: GvyaColors.background,
            title: Text(
              'Yoga Live Video Room',
              style: GvyaTypography.serifTitle(fontSize: 22),
            ),
          ),
          body: RefreshIndicator(
            color: GvyaColors.primary,
            onRefresh: widget.store.refreshLiveClassesAndRecordings,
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
                  _LiveSanctuaryHeroCard(
                    jitsiConfigured: widget.store.jitsiConfigured,
                    liveCount: liveNow.length,
                  ),
                  const SizedBox(height: 18),
                  _SegmentedToggle(
                    selectedIndex: _selectedTab,
                    onChanged: (idx) => setState(() => _selectedTab = idx),
                  ),
                  const SizedBox(height: 20),
                  if (_selectedTab == 0)
                    _buildLiveClassesSection(
                      onlineSessions: onlineSessions,
                      liveNow: liveNow,
                      upcoming: upcoming,
                    )
                  else
                    _buildRecordingsSection(recordings),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildLiveClassesSection({
    required List<ApiOnlineSession> onlineSessions,
    required List<ApiOnlineSession> liveNow,
    required List<ApiOnlineSession> upcoming,
  }) {
    if (widget.store.isLoading && onlineSessions.isEmpty) {
      return const GvyaLoadingStateCard(label: 'Loading online sessions...');
    }
    if (widget.store.liveErrorMessage != null && onlineSessions.isEmpty) {
      return GvyaErrorStateCard(
        title: 'Unable to load online sessions',
        message: widget.store.liveErrorMessage!,
        onRetry: widget.store.refreshLiveClassesAndRecordings,
      );
    }
    if (onlineSessions.isEmpty) {
      return GvyaEmptyStateCard(
        icon: Icons.videocam_off_outlined,
        title: 'No online sessions scheduled',
        subtitle: 'Online classes scheduled by GVYA will appear here.',
        actionLabel: 'Browse Schedule',
        onAction: widget.onBrowseSchedule,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!widget.store.jitsiConfigured) ...[
          const GvyaSurfaceCard(
            color: GvyaColors.surfaceCream,
            borderColor: GvyaColors.border,
            padding: EdgeInsets.all(14),
            child: Row(
              children: [
                Icon(
                  Icons.info_outline_rounded,
                  size: 18,
                  color: GvyaColors.primary,
                ),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Live video hosting is not yet configured on the server. Session details remain available.',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: GvyaColors.textSecondary,
                      height: 1.35,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
        ],
        if (liveNow.isNotEmpty) ...[
          Text(
            'Live Now',
            style: GvyaTypography.serifTitle(fontSize: 20),
          ),
          const SizedBox(height: 12),
          ...liveNow.map((s) => _OnlineSessionCard(
                session: s,
                onTap: () => _openSessionDetails(s),
              )),
          const SizedBox(height: 16),
        ],
        if (upcoming.isNotEmpty) ...[
          Text(
            'Eligible Live Sessions',
            style: GvyaTypography.serifTitle(fontSize: 20),
          ),
          const SizedBox(height: 12),
          ...upcoming.map((s) => _OnlineSessionCard(
                session: s,
                onTap: () => _openSessionDetails(s),
              )),
        ],
      ],
    );
  }

  Widget _buildRecordingsSection(List<ApiRecording> recordings) {
    if (widget.store.isLoading && recordings.isEmpty) {
      return const GvyaLoadingStateCard(label: 'Loading recordings...');
    }
    if (widget.store.liveErrorMessage != null && recordings.isEmpty) {
      return GvyaErrorStateCard(
        title: 'Unable to load recordings',
        message: widget.store.liveErrorMessage!,
        onRetry: widget.store.refreshLiveClassesAndRecordings,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!widget.store.storageConfigured) ...[
          const GvyaSurfaceCard(
            color: GvyaColors.surfaceCream,
            borderColor: GvyaColors.border,
            padding: EdgeInsets.all(14),
            child: Row(
              children: [
                Icon(
                  Icons.cloud_off_outlined,
                  size: 18,
                  color: GvyaColors.primary,
                ),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Private recording storage is not currently configured. Playback will be enabled once connected.',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: GvyaColors.textSecondary,
                      height: 1.35,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
        ],
        Text(
          'Authorized Recordings',
          style: GvyaTypography.serifTitle(fontSize: 20),
        ),
        const SizedBox(height: 12),
        if (recordings.isEmpty)
          const GvyaEmptyStateCard(
            icon: Icons.video_library_outlined,
            title: 'No recordings available',
            subtitle:
                'Recordings for your eligible online classes will appear here once processed.',
          )
        else
          ...recordings.map(
            (rec) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: GvyaSurfaceCard(
                hasShadow: true,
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
                    GvyaIconBox(
                      icon: rec.canPlay
                          ? Icons.play_circle_outline_rounded
                          : Icons.lock_clock_outlined,
                      size: 44,
                      iconSize: 22,
                      backgroundColor: GvyaColors.surfaceCream,
                      iconColor: rec.canPlay
                          ? GvyaColors.primary
                          : GvyaColors.textSecondary,
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            rec.title,
                            style: GvyaTypography.serifTitle(fontSize: 17),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            '${rec.instructor.fullName} • ${rec.durationLabel}',
                            style: GvyaTypography.sans(
                              fontSize: 13,
                              color: GvyaColors.textSecondary,
                            ),
                          ),
                          const SizedBox(height: 6),
                          GvyaStatusPill(
                            label: rec.status,
                            backgroundColor: rec.status == 'EXPIRED'
                                ? GvyaColors.surface
                                : GvyaColors.primarySoft,
                            borderColor: rec.status == 'EXPIRED'
                                ? GvyaColors.liveStreamRed
                                : Colors.transparent,
                            textColor: rec.status == 'EXPIRED'
                                ? GvyaColors.liveStreamRed
                                : GvyaColors.primary,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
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
    );
  }

  void _openSessionDetails(ApiOnlineSession session) {
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => LiveSessionDetailsScreen(
          session: session,
          store: widget.store,
        ),
      ),
    );
  }
}

class _OnlineSessionCard extends StatelessWidget {
  const _OnlineSessionCard({
    required this.session,
    required this.onTap,
  });

  final ApiOnlineSession session;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GvyaSurfaceCard(
        hasShadow: true,
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                GvyaStatusPill(
                  label: session.isLiveNow
                      ? 'LIVE NOW'
                      : session.isBooked
                          ? 'BOOKED'
                          : 'ONLINE',
                  backgroundColor: session.isLiveNow
                      ? GvyaColors.liveStreamRed
                      : GvyaColors.primarySoft,
                  textColor:
                      session.isLiveNow ? Colors.white : GvyaColors.primary,
                  fontSize: 10.5,
                  fontWeight: FontWeight.w700,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '${session.localDateLabel} • ${session.localTimeLabel}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.right,
                    style: GvyaTypography.sans(
                      fontSize: 12.5,
                      color: GvyaColors.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              session.title,
              style: GvyaTypography.serifTitle(fontSize: 18),
            ),
            const SizedBox(height: 4),
            Text(
              session.instructor.fullName,
              style: GvyaTypography.sans(
                fontSize: 13.5,
                color: GvyaColors.textSecondary,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Icon(
                  session.canJoin
                      ? Icons.check_circle_outline_rounded
                      : Icons.schedule_rounded,
                  size: 15,
                  color: session.canJoin
                      ? GvyaColors.primary
                      : GvyaColors.textMuted,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    session.canJoin
                        ? 'Ready to join securely'
                        : (session.ineligibilityReason ?? 'Check session details'),
                    style: GvyaTypography.sans(
                      fontSize: 12.5,
                      color: session.canJoin
                          ? GvyaColors.primaryDark
                          : GvyaColors.textSecondary,
                      fontWeight: session.canJoin
                          ? FontWeight.w600
                          : FontWeight.w400,
                    ),
                  ),
                ),
                const Icon(
                  Icons.chevron_right_rounded,
                  size: 20,
                  color: GvyaColors.textMuted,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _SegmentedToggle extends StatelessWidget {
  const _SegmentedToggle({
    required this.selectedIndex,
    required this.onChanged,
  });

  final int selectedIndex;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: GvyaColors.surfaceCream,
        borderRadius: GvyaRadii.cardRadius,
        border: Border.all(color: GvyaColors.border),
      ),
      child: Row(
        children: [
          _buildSegment(0, 'Live Classes', Icons.videocam_outlined),
          _buildSegment(1, 'Recordings', Icons.video_library_outlined),
        ],
      ),
    );
  }

  Widget _buildSegment(int index, String label, IconData icon) {
    final active = selectedIndex == index;
    return Expanded(
      child: InkWell(
        onTap: () => onChanged(index),
        borderRadius: GvyaRadii.buttonRadius,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
          decoration: BoxDecoration(
            color: active ? GvyaColors.primary : Colors.transparent,
            borderRadius: GvyaRadii.buttonRadius,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 16,
                color: active ? Colors.white : GvyaColors.textSecondary,
              ),
              const SizedBox(width: 5),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GvyaTypography.sans(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: active ? Colors.white : GvyaColors.textSecondary,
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

class _LiveSanctuaryHeroCard extends StatelessWidget {
  const _LiveSanctuaryHeroCard({
    required this.jitsiConfigured,
    required this.liveCount,
  });

  final bool jitsiConfigured;
  final int liveCount;

  @override
  Widget build(BuildContext context) {
    final pillLabel = liveCount > 0
        ? '$liveCount LIVE NOW'
        : jitsiConfigured
            ? 'SECURE LIVE ROOMS'
            : 'LIVE ROOM STATUS';

    return Container(
      decoration: BoxDecoration(
        color: GvyaColors.surfaceDark,
        borderRadius: GvyaRadii.largeCardRadius,
      ),
      padding: const EdgeInsets.all(22),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          GvyaStatusPill(
            label: pillLabel,
            backgroundColor: liveCount > 0
                ? GvyaColors.liveStreamRed
                : GvyaColors.primary,
            textColor: Colors.white,
            fontSize: 11,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.7,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            leading: Container(
              width: 7,
              height: 7,
              decoration: const BoxDecoration(
                color: Colors.white,
                shape: BoxShape.circle,
              ),
            ),
          ),
          const SizedBox(height: 18),
          Text(
            'Interactive Video Sanctuary',
            style: GvyaTypography.sans(
              fontSize: 21,
              fontWeight: FontWeight.w700,
              color: GvyaColors.textOnDark,
              height: 1.2,
            ),
          ),
          const SizedBox(height: 10),
          Text(
            'Practice with live audio/video. Your microphone joins muted by default to preserve studio stillness. Room access is verified by GVYA.',
            style: GvyaTypography.sans(
              fontSize: 14,
              color: GvyaColors.textOnDarkMuted,
              height: 1.45,
            ),
          ),
        ],
      ),
    );
  }
}
