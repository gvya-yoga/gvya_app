import '../network/api_client.dart';
import '../repositories/api_repositories.dart';
import '../repositories/auth_service.dart';
import 'live_meeting_launcher.dart';

/// Lightweight dependency container for the GVYA customer app.
class AppServices {
  AppServices({
    required this.authGateway,
    required this.apiClient,
    required this.users,
    required this.academy,
    required this.classes,
    required this.memberships,
    required this.bookings,
    required this.liveClasses,
    required this.meetingLauncher,
  });

  factory AppServices.production() {
    final auth = FirebaseAuthGateway();
    final client = ApiClient(
      tokenProvider: ({bool forceRefresh = false}) =>
          auth.getIdToken(forceRefresh: forceRefresh),
      onUnauthorized: () {
        // Trigger clean sign-out when token refresh still fails with 401.
        auth.signOut();
      },
    );
    return AppServices(
      authGateway: auth,
      apiClient: client,
      users: UserRepository(client),
      academy: AcademyRepository(client),
      classes: ClassesRepository(client),
      memberships: MembershipsRepository(client),
      bookings: BookingsRepository(client),
      liveClasses: LiveClassesRepository(client),
      meetingLauncher: JitsiMeetingLauncher(),
    );
  }

  final AuthGateway authGateway;
  final ApiClient apiClient;
  final UserRepository users;
  final AcademyRepository academy;
  final ClassesRepository classes;
  final MembershipsRepository memberships;
  final BookingsRepository bookings;
  final LiveClassesRepository liveClasses;
  final LiveMeetingLauncher meetingLauncher;

  void dispose() {
    apiClient.close();
  }
}
