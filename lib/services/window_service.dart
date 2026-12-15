import 'dart:io';
import 'package:flutter/services.dart';
import 'package:window_manager/window_manager.dart';

/// Minimize and close for the app window (Windows) / app (Android).
/// The Windows shortcut opens the app full screen, where there is no title bar,
/// so the app draws its own minimize and close buttons.
class WindowService with WindowListener {
  WindowService._();
  static final instance = WindowService._();
  static const _channel = MethodChannel('ritalicious/updater');

  bool _wasFullScreen = false;

  void init() {
    if (Platform.isWindows) windowManager.addListener(this);
  }

  bool get supported => Platform.isWindows || Platform.isAndroid;

  Future<void> minimize() async {
    if (Platform.isWindows) {
      // A full screen window can not be minimized reliably: leave full screen first
      // and go back to full screen when the user opens the app again.
      _wasFullScreen = await windowManager.isFullScreen();
      if (_wasFullScreen) await windowManager.setFullScreen(false);
      await windowManager.minimize();
    } else if (Platform.isAndroid) {
      try {
        await _channel.invokeMethod('minimize');
      } catch (_) {}
    }
  }

  Future<void> close() async {
    if (Platform.isWindows) {
      await windowManager.setPreventClose(false);
      await windowManager.close();
    } else if (Platform.isAndroid) {
      await SystemNavigator.pop();
    } else {
      exit(0);
    }
  }

  @override
  void onWindowRestore() {
    if (_wasFullScreen) {
      _wasFullScreen = false;
      windowManager.setFullScreen(true);
    }
  }
}
