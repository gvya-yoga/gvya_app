import 'package:flutter/material.dart';

import '../../../core/models/api_models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import 'instructor_session_manage_screen.dart';

/// Protected instructor view for managing assigned online sessions.
/// Backend strictly enforces INSTRUCTOR/ADMIN authorization and ownership.
class InstructorSessionsScreen extends StatefulWidget {
  const InstructorSessionsScreen({
    super.key,
    required this.store,
  });

  final CustomerSessionStore store;

  @override
  State<InstructorSessionsScreen> createState() =>
      _InstructorSessionsScreenState();
}

class _InstructorSessionsScreenState extends State<InstructorSessionsScreen> {
  bool _loading = true;
  String? _error;
  List<ApiInstructorOnlineSession> _sessions = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final items = await widget.store.services.liveClasses
          .listInstructorOnlineSessions();
      if (mounted) {
        setState(() {
          _sessions = items;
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
          _error = 'Unable to load assigned online classes.';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GvyaColors.background,
      appBar: AppBar(
        backgroundColor: GvyaColors.background,
        title: Text(
          'Instructor Online Classes',
          style: GvyaTypography.serifTitle(fontSize: 21),
        ),
      ),
      body: RefreshIndicator(
        color: GvyaColors.primary,
        onRefresh: _load,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(
            GvyaSpacing.lg,
            GvyaSpacing.sm,
            GvyaSpacing.lg,
            GvyaSpacing.xl,
          ),
          child: _loading
              ? const GvyaLoadingStateCard(
                  label: 'Loading assigned online sessions...',
                )
              : _error != null
                  ? GvyaErrorStateCard(
                      title: 'Access unavailable',
                      message: _error!,
                      onRetry: _load,
                    )
                  : _sessions.isEmpty
                      ? const GvyaEmptyStateCard(
                          icon: Icons.co_present_outlined,
                          title: 'No assigned online classes',
                          subtitle:
                              'Online classes assigned to your instructor account will appear here.',
                        )
                      : Column(
                          children: _sessions
                              .map(
                                (s) => Padding(
                                  padding: const EdgeInsets.only(bottom: 12),
                                  child: GvyaSurfaceCard(
                                    hasShadow: true,
                                    onTap: () async {
                                      await Navigator.push(
                                        context,
                                        MaterialPageRoute<void>(
                                          builder: (_) =>
                                              InstructorSessionManageScreen(
                                            session: s,
                                            store: widget.store,
                                          ),
                                        ),
                                      );
                                      if (mounted) await _load();
                                    },
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            GvyaStatusPill(
                                              label: s.liveRoomStatus,
                                              backgroundColor:
                                                  s.liveRoomStatus == 'OPEN'
                                                      ? GvyaColors.liveStreamRed
                                                      : GvyaColors.primarySoft,
                                              textColor:
                                                  s.liveRoomStatus == 'OPEN'
                                                      ? Colors.white
                                                      : GvyaColors.primary,
                                              fontSize: 10.5,
                                              fontWeight: FontWeight.w700,
                                            ),
                                            const SizedBox(width: 8),
                                            Expanded(
                                              child: Text(
                                                '${s.localDateLabel} • ${s.localTimeLabel}',
                                                textAlign: TextAlign.right,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: GvyaTypography.sans(
                                                  fontSize: 12.5,
                                                  color:
                                                      GvyaColors.textSecondary,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 10),
                                        Text(
                                          s.title,
                                          style: GvyaTypography.serifTitle(
                                            fontSize: 18,
                                          ),
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          '${s.bookedCount}/${s.capacity} booked • ${s.uniqueJoinedCount} joined • ${s.recordingsCount} recordings',
                                          style: GvyaTypography.sans(
                                            fontSize: 13,
                                            color: GvyaColors.textSecondary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              )
                              .toList(),
                        ),
        ),
      ),
    );
  }
}
