import 'package:flutter/material.dart';

import '../theme/gvya_colors.dart';
import '../theme/gvya_typography.dart';

class GvyaNavDestination {
  const GvyaNavDestination({
    required this.label,
    required this.icon,
    required this.activeIcon,
  });

  final String label;
  final IconData icon;
  final IconData activeIcon;
}

/// Fixed 5-destination bottom navigation bar matching the reference screenshots.
class GvyaBottomNav extends StatelessWidget {
  const GvyaBottomNav({
    super.key,
    required this.currentIndex,
    required this.onSelected,
  });

  final int currentIndex;
  final ValueChanged<int> onSelected;

  static const List<GvyaNavDestination> destinations = [
    GvyaNavDestination(
      label: 'Home',
      icon: Icons.home_outlined,
      activeIcon: Icons.home_rounded,
    ),
    GvyaNavDestination(
      label: 'Schedule',
      icon: Icons.calendar_today_outlined,
      activeIcon: Icons.calendar_today_rounded,
    ),
    GvyaNavDestination(
      label: 'Yoga Live',
      icon: Icons.videocam_outlined,
      activeIcon: Icons.videocam_rounded,
    ),
    GvyaNavDestination(
      label: 'Memberships',
      icon: Icons.card_membership_outlined,
      activeIcon: Icons.card_membership_rounded,
    ),
    GvyaNavDestination(
      label: 'Profile',
      icon: Icons.person_outline_rounded,
      activeIcon: Icons.person_rounded,
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: GvyaColors.surface,
        border: Border(
          top: BorderSide(color: GvyaColors.border, width: 1),
        ),
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 64,
          child: Row(
            children: List.generate(destinations.length, (index) {
              final item = destinations[index];
              final isSelected = index == currentIndex;
              final color =
                  isSelected ? GvyaColors.primary : GvyaColors.textMuted;

              return Expanded(
                child: InkWell(
                  onTap: () => onSelected(index),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          isSelected ? item.activeIcon : item.icon,
                          size: 24,
                          color: color,
                        ),
                        const SizedBox(height: 3),
                        Text(
                          item.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GvyaTypography.sans(
                            fontSize: 11,
                            fontWeight: isSelected
                                ? FontWeight.w600
                                : FontWeight.w500,
                            color: color,
                            height: 1.1,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }
}
