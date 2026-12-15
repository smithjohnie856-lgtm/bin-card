import 'dart:async';
import 'package:flutter/material.dart';
import '../services/update_service.dart';

/// Wraps the app and updates it AUTOMATICALLY, with nothing for the user to do:
///  - the moment the app is opened it checks for a newer version,
///  - then it checks again every [_every] while the app stays open,
///  - a newer version is downloaded and installed by itself and the app re-opens.
/// Only a small progress bar is shown at the bottom. No button, no question.
class UpdateGate extends StatefulWidget {
  final Widget child;
  const UpdateGate({super.key, required this.child});

  @override
  State<UpdateGate> createState() => _UpdateGateState();
}

class _UpdateGateState extends State<UpdateGate> with WidgetsBindingObserver {
  static const _every = Duration(minutes: 20);
  bool _busy = false; // an update is being downloaded / installed
  bool _running = false; // a check is in progress
  bool _askedAndroidPermission = false;
  double? _progress;
  String _status = '';
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => _run(atStart: true));
    _timer = Timer.periodic(_every, (_) => _run());
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _run();
  }

  /// A later check never interrupts the user: it waits while a dialog or another
  /// page is open (the user may be typing).
  bool get _userIsBusy {
    final nav = Navigator.maybeOf(context);
    return nav != null && nav.canPop();
  }

  Future<void> _run({bool atStart = false}) async {
    if (_running || !mounted) return;
    if (!atStart && _userIsBusy) return;
    _running = true;
    try {
      final info = await UpdateService.check();
      if (info == null || !mounted) return;
      setState(() {
        _busy = true;
        _progress = null;
        _status = 'Toleo jipya ${info.version} linapakuliwa...';
      });
      final file = await UpdateService.download(info, (v) {
        if (mounted) setState(() => _progress = v);
      });
      if (!mounted) return;
      setState(() {
        _progress = null;
        _status = 'Inasakinisha toleo jipya...';
      });
      final ok = await UpdateService.install(file, askPermission: !_askedAndroidPermission);
      if (!ok) _askedAndroidPermission = true;
      await Future.delayed(const Duration(seconds: 3));
    } catch (_) {
      // Offline or download failed: keep using the current version, try again later.
    } finally {
      _running = false;
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        widget.child,
        if (_busy)
          Positioned(
            left: 12,
            right: 12,
            bottom: 12,
            child: Material(
              elevation: 6,
              borderRadius: BorderRadius.circular(10),
              color: const Color(0xFF205080),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(_status, style: const TextStyle(color: Colors.white, fontSize: 13)),
                  const SizedBox(height: 8),
                  LinearProgressIndicator(value: _progress, color: Colors.white, backgroundColor: Colors.white24),
                ]),
              ),
            ),
          ),
      ],
    );
  }
}
