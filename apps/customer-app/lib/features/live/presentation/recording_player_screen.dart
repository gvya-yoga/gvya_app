import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../../core/models/api_models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_state_views.dart';

/// Streams an authorized recording strictly through a freshly requested
/// short-lived pre-signed URL issued by NestJS. Never logs the playback URL.
class RecordingPlayerScreen extends StatefulWidget {
  const RecordingPlayerScreen({
    super.key,
    required this.recording,
    required this.store,
  });

  final ApiRecording recording;
  final CustomerSessionStore store;

  @override
  State<RecordingPlayerScreen> createState() => _RecordingPlayerScreenState();
}

class _RecordingPlayerScreenState extends State<RecordingPlayerScreen> {
  VideoPlayerController? _controller;
  bool _loading = true;
  String? _errorMessage;
  DateTime? _urlExpiresAtUtc;

  @override
  void initState() {
    super.initState();
    _loadSignedPlayback();
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  Future<void> _loadSignedPlayback() async {
    _controller?.dispose();
    _controller = null;
    setState(() {
      _loading = true;
      _errorMessage = null;
    });

    try {
      final playback = await widget.store.services.liveClasses
          .requestPlaybackUrl(widget.recording.id);

      final ctrl = VideoPlayerController.networkUrl(
        Uri.parse(playback.playbackUrl),
      );
      await ctrl.initialize();
      if (!mounted) {
        await ctrl.dispose();
        return;
      }
      ctrl.addListener(_onPlayerChanged);
      setState(() {
        _controller = ctrl;
        _urlExpiresAtUtc = playback.expiresAtUtc;
        _loading = false;
      });
      await ctrl.play();
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _errorMessage = e.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _errorMessage =
              'Unable to play this recording. The link may have expired or storage is unreachable.';
        });
      }
    }
  }

  void _onPlayerChanged() {
    if (mounted) setState(() {});
  }

  String _formatDuration(Duration d) {
    final mins = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final secs = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return d.inHours > 0 ? '${d.inHours}:$mins:$secs' : '$mins:$secs';
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = _controller;

    return Scaffold(
      backgroundColor: GvyaColors.surfaceDark,
      appBar: AppBar(
        backgroundColor: GvyaColors.surfaceDark,
        iconTheme: const IconThemeData(color: GvyaColors.textOnDark),
        title: Text(
          widget.recording.title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: GvyaTypography.sans(
            fontSize: 16,
            fontWeight: FontWeight.w600,
            color: GvyaColors.textOnDark,
          ),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(GvyaSpacing.lg),
          child: _loading
              ? const Center(
                  child: GvyaLoadingStateCard(
                    label: 'Authorizing secure playback...',
                  ),
                )
              : _errorMessage != null || ctrl == null
                  ? Center(
                      child: GvyaErrorStateCard(
                        title: 'Playback unavailable',
                        message: _errorMessage ?? 'Unable to open video.',
                        onRetry: _loadSignedPlayback,
                      ),
                    )
                  : Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        AspectRatio(
                          aspectRatio: ctrl.value.aspectRatio > 0
                              ? ctrl.value.aspectRatio
                              : 16 / 9,
                          child: ClipRRect(
                            borderRadius: GvyaRadii.cardRadius,
                            child: VideoPlayer(ctrl),
                          ),
                        ),
                        const SizedBox(height: 16),
                        VideoProgressIndicator(
                          ctrl,
                          allowScrubbing: true,
                          colors: const VideoProgressColors(
                            playedColor: GvyaColors.primary,
                            bufferedColor: GvyaColors.textMuted,
                            backgroundColor: Colors.white24,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              _formatDuration(ctrl.value.position),
                              style: GvyaTypography.sans(
                                fontSize: 12.5,
                                color: GvyaColors.textOnDarkMuted,
                              ),
                            ),
                            Text(
                              _formatDuration(ctrl.value.duration),
                              style: GvyaTypography.sans(
                                fontSize: 12.5,
                                color: GvyaColors.textOnDarkMuted,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 18),
                        IconButton.filled(
                          onPressed: () {
                            ctrl.value.isPlaying ? ctrl.pause() : ctrl.play();
                          },
                          style: IconButton.styleFrom(
                            backgroundColor: GvyaColors.primary,
                            padding: const EdgeInsets.all(14),
                          ),
                          icon: Icon(
                            ctrl.value.isPlaying
                                ? Icons.pause_rounded
                                : Icons.play_arrow_rounded,
                            color: Colors.white,
                            size: 32,
                          ),
                        ),
                        if (_urlExpiresAtUtc != null) ...[
                          const SizedBox(height: 16),
                          Text(
                            'Secure short-lived playback link active.',
                            style: GvyaTypography.sans(
                              fontSize: 12,
                              color: GvyaColors.textOnDarkMuted,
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
