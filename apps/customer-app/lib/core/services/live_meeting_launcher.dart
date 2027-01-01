import 'package:flutter/foundation.dart';
import 'package:jitsi_meet_flutter_sdk/jitsi_meet_flutter_sdk.dart';

import '../models/api_models.dart';

enum LiveMeetingLaunchOutcome {
  joined,
  terminated,
  unsupportedPlatform,
  failed,
}

class LiveMeetingResult {
  const LiveMeetingResult({
    required this.outcome,
    this.errorMessage,
  });

  final LiveMeetingLaunchOutcome outcome;
  final String? errorMessage;
}

/// Abstraction over the native Jitsi Meet Flutter SDK so meeting launch logic
/// stays cleanly separated from UI widgets and can be unit-tested.
abstract interface class LiveMeetingLauncher {
  Future<LiveMeetingResult> joinMeeting({
    required ApiLiveJoinCredentials credentials,
    String? userEmail,
    VoidCallback? onConferenceJoined,
    void Function(Object? error)? onConferenceTerminated,
    VoidCallback? onReadyToClose,
  });

  Future<void> hangUp();
}

/// Production Jitsi Meet SDK integration (Android & iOS).
/// Web is not supported by jitsi_meet_flutter_sdk.
class JitsiMeetingLauncher implements LiveMeetingLauncher {
  JitsiMeetingLauncher() : _jitsi = JitsiMeet();

  final JitsiMeet _jitsi;

  @override
  Future<LiveMeetingResult> joinMeeting({
    required ApiLiveJoinCredentials credentials,
    String? userEmail,
    VoidCallback? onConferenceJoined,
    void Function(Object? error)? onConferenceTerminated,
    VoidCallback? onReadyToClose,
  }) async {
    if (kIsWeb ||
        (defaultTargetPlatform != TargetPlatform.android &&
            defaultTargetPlatform != TargetPlatform.iOS)) {
      return const LiveMeetingResult(
        outcome: LiveMeetingLaunchOutcome.unsupportedPlatform,
        errorMessage:
            'Live video rooms are supported on Android and iOS devices.',
      );
    }

    try {
      final options = JitsiMeetConferenceOptions(
        serverURL: credentials.serverUrl,
        room: credentials.roomName,
        token: credentials.jwt,
        configOverrides: {
          'startWithAudioMuted': credentials.startWithAudioMuted,
          'startWithVideoMuted': credentials.startWithVideoMuted,
          'subject': credentials.sessionTitle,
          'disableInviteFunctions': true,
          'prejoinPageEnabled': true,
        },
        featureFlags: {
          FeatureFlags.welcomePageEnabled: false,
          FeatureFlags.inviteEnabled: false,
          FeatureFlags.addPeopleEnabled: false,
          FeatureFlags.liveStreamingEnabled: false,
          FeatureFlags.lobbyModeEnabled: credentials.isModerator,
          FeatureFlags.recordingEnabled:
              credentials.isModerator && credentials.recordingEnabled,
          FeatureFlags.raiseHandEnabled: true,
          FeatureFlags.meetingNameEnabled: true,
          FeatureFlags.pipEnabled: true,
        },
        userInfo: JitsiMeetUserInfo(
          displayName: credentials.displayName,
          email: userEmail ?? '',
        ),
      );

      final listener = JitsiMeetEventListener(
        conferenceJoined: (_) => onConferenceJoined?.call(),
        conferenceTerminated: (_, error) => onConferenceTerminated?.call(error),
        readyToClose: () => onReadyToClose?.call(),
      );

      await _jitsi.join(options, listener);
      return const LiveMeetingResult(outcome: LiveMeetingLaunchOutcome.joined);
    } catch (_) {
      // Never log raw JWT or credentials.
      return const LiveMeetingResult(
        outcome: LiveMeetingLaunchOutcome.failed,
        errorMessage:
            'Unable to open the live video room. Please verify your connection and try again.',
      );
    }
  }

  @override
  Future<void> hangUp() async {
    if (kIsWeb) return;
    try {
      await _jitsi.hangUp();
    } catch (_) {
      // Best-effort cleanup only.
    }
  }
}
