import 'package:flutter/material.dart';

import '../../../core/services/app_services.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/widgets/gvya_bottom_nav.dart';
import '../../classes/presentation/class_details_screen.dart';
import '../../home/presentation/home_screen.dart';
import '../../live/presentation/live_screen.dart';
import '../../memberships/presentation/memberships_screen.dart';
import '../../profile/presentation/profile_screen.dart';
import '../../schedule/presentation/schedule_screen.dart';

class MainShell extends StatefulWidget {
  const MainShell({
    super.key,
    required this.services,
  });

  final AppServices services;

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  static const int _homeTab = 0;
  static const int _scheduleTab = 1;
  static const int _liveTab = 2;
  static const int _membershipsTab = 3;
  static const int _profileTab = 4;

  late final CustomerSessionStore _store;
  final GlobalKey<ScheduleScreenState> _scheduleKey =
      GlobalKey<ScheduleScreenState>();

  int _currentIndex = _homeTab;

  @override
  void initState() {
    super.initState();
    _store = CustomerSessionStore(services: widget.services);
    _store.loadAll();
  }

  @override
  void dispose() {
    _store.dispose();
    super.dispose();
  }

  void _goToTab(int index) {
    if (_currentIndex == index) return;
    setState(() => _currentIndex = index);
  }

  void _openSchedule({String? mode}) {
    if (mode != null) {
      _scheduleKey.currentState?.setMode(mode);
    }
    _goToTab(_scheduleTab);
  }

  Future<void> _signOut() async {
    _store.clear();
    await widget.services.authGateway.signOut();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _currentIndex == _homeTab,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _currentIndex != _homeTab) {
          _goToTab(_homeTab);
        }
      },
      child: Scaffold(
        body: IndexedStack(
        index: _currentIndex,
        children: [
          ListenableBuilder(
            listenable: _store,
            builder: (_, _) => HomeScreen(
              profile: _store.profile,
              academyConfig: _store.academyConfig,
              activeMembership: _store.activeMembership,
              weeklySummary: _store.weeklySummary,
              todaysSessions: _store.todaysSessions,
              isLoading: _store.isLoading,
              errorMessage: _store.errorMessage,
              onRefresh: _store.loadAll,
              onOpenProfile: () => _goToTab(_profileTab),
              onExplorePasses: () => _goToTab(_membershipsTab),
              onOpenLiveStreams: () => _goToTab(_liveTab),
              onOpenStudioSessions: () => _openSchedule(mode: 'OFFLINE'),
              onOpenFullCalendar: () => _openSchedule(),
              onOpenSession: (session) {
                Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        ClassDetailsScreen(session: session, store: _store),
                  ),
                );
              },
            ),
          ),
          ScheduleScreen(key: _scheduleKey, store: _store),
          LiveScreen(
            store: _store,
            onBrowseSchedule: () => _openSchedule(mode: 'ONLINE'),
          ),
          MembershipsScreen(store: _store),
          ProfileScreen(
            store: _store,
            onOpenMemberships: () => _goToTab(_membershipsTab),
            onOpenSchedule: () => _openSchedule(),
            onSignOut: _signOut,
          ),
        ],
      ),
      bottomNavigationBar: GvyaBottomNav(
        currentIndex: _currentIndex,
        onSelected: _goToTab,
      ),
      ),
    );
  }
}
