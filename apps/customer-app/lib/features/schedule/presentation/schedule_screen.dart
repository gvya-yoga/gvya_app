import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../core/models/api_models.dart';
import '../../../core/services/customer_session_store.dart';
import '../../../core/theme/gvya_colors.dart';
import '../../../core/theme/gvya_spacing.dart';
import '../../../core/theme/gvya_typography.dart';
import '../../../core/widgets/gvya_state_views.dart';
import '../../../core/widgets/gvya_status_pill.dart';
import '../../../core/widgets/gvya_surface_card.dart';
import '../../classes/presentation/class_details_screen.dart';

class ScheduleScreen extends StatefulWidget {
  const ScheduleScreen({
    super.key,
    required this.store,
    this.initialMode,
  });

  final CustomerSessionStore store;
  final String? initialMode; // 'ONLINE' | 'OFFLINE'

  @override
  State<ScheduleScreen> createState() => ScheduleScreenState();
}

class ScheduleScreenState extends State<ScheduleScreen> {
  late DateTime _weekStart;
  late List<DateTime> _days;
  int _selectedDayIndex = 0;
  String _selectedCategory = 'All Categories';
  String _selectedMode = 'ONLINE';
  String _selectedLevel = 'ALL';

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _weekStart = DateTime(now.year, now.month, now.day);
    _days = List.generate(7, (i) => _weekStart.add(Duration(days: i)));
    if (widget.initialMode != null) {
      _selectedMode = widget.initialMode!;
    }
  }

  void _shiftWeek(int offsetDays) {
    setState(() {
      _weekStart = _weekStart.add(Duration(days: offsetDays));
      _days = List.generate(7, (i) => _weekStart.add(Duration(days: i)));
      _selectedDayIndex = 0;
    });
  }

  void setMode(String mode) {
    if (_selectedMode != mode) {
      setState(() => _selectedMode = mode);
    }
  }

  void _resetFilters() {
    final now = DateTime.now();
    setState(() {
      _weekStart = DateTime(now.year, now.month, now.day);
      _days = List.generate(7, (i) => _weekStart.add(Duration(days: i)));
      _selectedDayIndex = 0;
      _selectedCategory = 'All Categories';
      _selectedMode = 'ONLINE';
      _selectedLevel = 'ALL';
    });
  }

  List<String> _availableCategories(List<ApiClassSession> allSessions) {
    final set = <String>{'All Categories'};
    for (final s in allSessions) {
      if (s.category != null && s.category!.trim().isNotEmpty) {
        set.add(s.category!.trim());
      }
    }
    return set.toList();
  }

  List<ApiClassSession> _filteredSessions(List<ApiClassSession> allSessions) {
    final target = _days[_selectedDayIndex];
    return allSessions.where((s) {
      final local = s.startsAtUtc.toLocal();
      final sameDay = local.year == target.year &&
          local.month == target.month &&
          local.day == target.day;
      if (!sameDay) return false;
      if (s.mode != _selectedMode) return false;
      if (_selectedCategory != 'All Categories' &&
          s.category != _selectedCategory) {
        return false;
      }
      if (_selectedLevel != 'ALL' && s.level != _selectedLevel) return false;
      return true;
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.store,
      builder: (context, _) {
        final categories = _availableCategories(widget.store.sessions);
        final filtered = _filteredSessions(widget.store.sessions);
        final isOnline = _selectedMode == 'ONLINE';

        return Scaffold(
          backgroundColor: GvyaColors.background,
          appBar: AppBar(
            backgroundColor: GvyaColors.surface,
            title: Text(
              'Daily Class Schedule',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: GvyaTypography.serifTitle(fontSize: 21),
            ),
            actions: [
              IconButton(
                tooltip: 'Filter classes',
                onPressed: () => _openFilterSheet(context),
                icon: const Icon(
                  Icons.filter_list_rounded,
                  color: GvyaColors.primary,
                ),
              ),
              TextButton(
                onPressed: _resetFilters,
                style: TextButton.styleFrom(
                  foregroundColor: GvyaColors.primary,
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  minimumSize: const Size(0, 40),
                ),
                child: Text(
                  'Reset',
                  style: GvyaTypography.sans(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: GvyaColors.primary,
                  ),
                ),
              ),
              const SizedBox(width: 4),
            ],
          ),
          body: Column(
            children: [
              Container(
                color: GvyaColors.surface,
                padding: const EdgeInsets.only(bottom: 14),
                child: Column(
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      child: Row(
                        children: [
                          IconButton(
                            tooltip: 'Previous week',
                            onPressed: () => _shiftWeek(-7),
                            icon: const Icon(
                              Icons.chevron_left_rounded,
                              color: GvyaColors.primary,
                            ),
                          ),
                          Expanded(
                            child: Text(
                              '${DateFormat('dd MMM').format(_days.first)} – ${DateFormat('dd MMM yyyy').format(_days.last)}',
                              textAlign: TextAlign.center,
                              style: GvyaTypography.sans(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                color: GvyaColors.textSecondary,
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: 'Next week',
                            onPressed: () => _shiftWeek(7),
                            icon: const Icon(
                              Icons.chevron_right_rounded,
                              color: GvyaColors.primary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    _WeekDateStrip(
                      days: _days,
                      selectedIndex: _selectedDayIndex,
                      onSelect: (idx) =>
                          setState(() => _selectedDayIndex = idx),
                    ),
                    const SizedBox(height: 14),
                    _CategoryChipRow(
                      categories: categories,
                      selected: _selectedCategory,
                      onSelect: (cat) =>
                          setState(() => _selectedCategory = cat),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  GvyaSpacing.md,
                  GvyaSpacing.md,
                  GvyaSpacing.md,
                  GvyaSpacing.sm,
                ),
                child: _ModeToggle(
                  selectedMode: _selectedMode,
                  onSelect: (mode) => setState(() => _selectedMode = mode),
                ),
              ),
              Expanded(
                child: RefreshIndicator(
                  color: GvyaColors.primary,
                  onRefresh: widget.store.refreshBookingsAndSessions,
                  child: widget.store.isLoading && widget.store.sessions.isEmpty
                      ? const Center(
                          child: Padding(
                            padding: EdgeInsets.all(GvyaSpacing.lg),
                            child: GvyaLoadingStateCard(
                              label: 'Loading class schedule...',
                            ),
                          ),
                        )
                      : widget.store.errorMessage != null &&
                              widget.store.sessions.isEmpty
                          ? Center(
                              child: Padding(
                                padding: const EdgeInsets.all(GvyaSpacing.lg),
                                child: GvyaErrorStateCard(
                                  title: 'Unable to load schedule',
                                  message: widget.store.errorMessage!,
                                  onRetry: widget.store.loadAll,
                                ),
                              ),
                            )
                          : filtered.isEmpty
                              ? ListView(
                                  physics:
                                      const AlwaysScrollableScrollPhysics(),
                                  children: [
                                    const SizedBox(height: 60),
                                    _EmptyScheduleState(isOnline: isOnline),
                                  ],
                                )
                              : ListView.separated(
                                  physics:
                                      const AlwaysScrollableScrollPhysics(),
                                  padding: const EdgeInsets.fromLTRB(
                                    GvyaSpacing.md,
                                    GvyaSpacing.xs,
                                    GvyaSpacing.md,
                                    GvyaSpacing.xl,
                                  ),
                                  itemCount: filtered.length,
                                  separatorBuilder: (_, _) =>
                                      const SizedBox(height: 12),
                                  itemBuilder: (context, index) {
                                    final session = filtered[index];
                                    final isReserved = widget.store
                                            .findUpcomingBookingForSession(
                                              session.id,
                                            ) !=
                                        null;
                                    return _SessionCard(
                                      session: session,
                                      isReserved: isReserved,
                                      onTap: () {
                                        Navigator.push(
                                          context,
                                          MaterialPageRoute<void>(
                                            builder: (_) => ClassDetailsScreen(
                                              session: session,
                                              store: widget.store,
                                            ),
                                          ),
                                        );
                                      },
                                    );
                                  },
                                ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  void _openFilterSheet(BuildContext context) {
    const levels = ['ALL', 'BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'OPEN'];
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) {
        return StatefulBuilder(
          builder: (_, setSheetState) {
            return SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Filter Classes',
                      style: GvyaTypography.serifTitle(fontSize: 22),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Refine sessions by practice level.',
                      style: GvyaTypography.sans(
                        fontSize: 13.5,
                        color: GvyaColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 16),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: levels.map((level) {
                        final selected = _selectedLevel == level;
                        return ChoiceChip(
                          label: Text(
                            level == 'ALL'
                                ? 'All Levels'
                                : level[0] + level.substring(1).toLowerCase(),
                          ),
                          selected: selected,
                          selectedColor: GvyaColors.primary,
                          backgroundColor: GvyaColors.surface,
                          labelStyle: GvyaTypography.sans(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w500,
                            color: selected
                                ? Colors.white
                                : GvyaColors.textPrimary,
                          ),
                          onSelected: (_) {
                            setState(() => _selectedLevel = level);
                            setSheetState(() {});
                          },
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 20),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        onPressed: () => Navigator.pop(sheetContext),
                        style: FilledButton.styleFrom(
                          backgroundColor: GvyaColors.primary,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: const RoundedRectangleBorder(
                            borderRadius: GvyaRadii.buttonRadius,
                          ),
                        ),
                        child: const Text('Apply'),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }
}

class _WeekDateStrip extends StatelessWidget {
  const _WeekDateStrip({
    required this.days,
    required this.selectedIndex,
    required this.onSelect,
  });

  final List<DateTime> days;
  final int selectedIndex;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final dayFmt = DateFormat('EEE');
    return SizedBox(
      height: 72,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        itemCount: days.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final day = days[index];
          final selected = index == selectedIndex;

          return InkWell(
            onTap: () => onSelect(index),
            borderRadius: GvyaRadii.cardRadius,
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 160),
              width: 54,
              decoration: BoxDecoration(
                color: selected ? GvyaColors.primary : GvyaColors.background,
                borderRadius: GvyaRadii.cardRadius,
                border: Border.all(
                  color: selected ? GvyaColors.primary : GvyaColors.border,
                ),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    dayFmt.format(day).toUpperCase(),
                    style: GvyaTypography.sans(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: selected
                          ? Colors.white.withValues(alpha: 0.9)
                          : GvyaColors.textSecondary,
                      letterSpacing: 0.4,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    day.day.toString(),
                    style: GvyaTypography.sans(
                      fontSize: 19,
                      fontWeight: FontWeight.w700,
                      color: selected ? Colors.white : GvyaColors.textPrimary,
                      height: 1.05,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _CategoryChipRow extends StatelessWidget {
  const _CategoryChipRow({
    required this.categories,
    required this.selected,
    required this.onSelect,
  });

  final List<String> categories;
  final String selected;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 40,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        itemCount: categories.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final category = categories[index];
          final isSelected = category == selected;

          return InkWell(
            onTap: () => onSelect(category),
            borderRadius: BorderRadius.circular(GvyaRadii.pill),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                color: isSelected ? GvyaColors.primary : GvyaColors.surface,
                borderRadius: BorderRadius.circular(GvyaRadii.pill),
                border: Border.all(
                  color:
                      isSelected ? GvyaColors.primary : GvyaColors.chipBorder,
                ),
              ),
              alignment: Alignment.center,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (isSelected) ...[
                    const Icon(
                      Icons.check_rounded,
                      size: 16,
                      color: Colors.white,
                    ),
                    const SizedBox(width: 6),
                  ],
                  Text(
                    category,
                    style: GvyaTypography.sans(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w500,
                      color:
                          isSelected ? Colors.white : GvyaColors.textPrimary,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _ModeToggle extends StatelessWidget {
  const _ModeToggle({
    required this.selectedMode,
    required this.onSelect,
  });

  final String selectedMode;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 70,
      decoration: BoxDecoration(
        color: GvyaColors.surfaceMuted,
        borderRadius: GvyaRadii.cardRadius,
      ),
      child: Row(
        children: [
          Expanded(
            child: _ModeOption(
              icon: Icons.videocam_rounded,
              label: 'ONLINE CLASSES',
              isSelected: selectedMode == 'ONLINE',
              onTap: () => onSelect('ONLINE'),
            ),
          ),
          Expanded(
            child: _ModeOption(
              icon: Icons.spa_rounded,
              label: 'OFFLINE CLASSES',
              isSelected: selectedMode == 'OFFLINE',
              onTap: () => onSelect('OFFLINE'),
            ),
          ),
        ],
      ),
    );
  }
}

class _ModeOption extends StatelessWidget {
  const _ModeOption({
    required this.icon,
    required this.label,
    required this.isSelected,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fg = isSelected ? Colors.white : GvyaColors.textSecondary;

    return InkWell(
      onTap: onTap,
      borderRadius: GvyaRadii.cardRadius,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        decoration: BoxDecoration(
          color: isSelected ? GvyaColors.primary : Colors.transparent,
          borderRadius: GvyaRadii.cardRadius,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 19, color: fg),
            const SizedBox(height: 5),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: GvyaTypography.sans(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: fg,
                letterSpacing: 0.4,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyScheduleState extends StatelessWidget {
  const _EmptyScheduleState({required this.isOnline});

  final bool isOnline;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(GvyaSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              isOnline ? Icons.videocam_off_rounded : Icons.event_busy_outlined,
              size: 46,
              color: GvyaColors.textMuted.withValues(alpha: 0.8),
            ),
            const SizedBox(height: 16),
            Text(
              isOnline
                  ? 'No Online Classes on this date'
                  : 'No Offline Classes on this date',
              textAlign: TextAlign.center,
              style: GvyaTypography.sans(
                fontSize: 16.5,
                fontWeight: FontWeight.w500,
                color: GvyaColors.textSecondary,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'Check surrounding days in calendar',
              textAlign: TextAlign.center,
              style: GvyaTypography.sans(
                fontSize: 13.5,
                color: GvyaColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SessionCard extends StatelessWidget {
  const _SessionCard({
    required this.session,
    required this.isReserved,
    required this.onTap,
  });

  final ApiClassSession session;
  final bool isReserved;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GvyaSurfaceCard(
      onTap: onTap,
      hasShadow: true,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  '${session.localTimeLabel} • ${session.durationMinutes} min',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GvyaTypography.sans(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: GvyaColors.primary,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: GvyaStatusPill(
                  label: isReserved
                      ? 'BOOKED'
                      : session.isFull
                          ? 'FULL'
                          : '${session.remainingCapacity} spots left',
                  backgroundColor: isReserved
                      ? GvyaColors.primarySoft
                      : GvyaColors.surfaceCream,
                  textColor: session.isFull && !isReserved
                      ? GvyaColors.textMuted
                      : GvyaColors.primary,
                  fontSize: 11,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            session.title,
            style: GvyaTypography.serifTitle(fontSize: 18),
          ),
          const SizedBox(height: 6),
          Text(
            '${session.instructor.fullName} • ${session.level}',
            style: GvyaTypography.sans(
              fontSize: 13.5,
              color: GvyaColors.textSecondary,
            ),
          ),
          if (session.locationLabel != null) ...[
            const SizedBox(height: 4),
            Text(
              session.locationLabel!,
              style: GvyaTypography.sans(
                fontSize: 12.5,
                color: GvyaColors.textMuted,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
