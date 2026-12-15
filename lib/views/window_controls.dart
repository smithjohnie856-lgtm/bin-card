import 'package:flutter/material.dart';
import '../services/window_service.dart';

/// Minimize and close buttons shown at the right of the top bar.
class WindowControls extends StatelessWidget {
  const WindowControls({super.key});

  @override
  Widget build(BuildContext context) {
    if (!WindowService.instance.supported) return const SizedBox.shrink();
    return Row(mainAxisSize: MainAxisSize.min, children: [
      IconButton(
        icon: const Icon(Icons.remove, color: Colors.white),
        tooltip: 'Minimize',
        onPressed: () => WindowService.instance.minimize(),
      ),
      IconButton(
        icon: const Icon(Icons.close, color: Colors.white),
        tooltip: 'Funga programu (Close)',
        onPressed: () => WindowService.instance.close(),
      ),
      const SizedBox(width: 4),
    ]);
  }
}
