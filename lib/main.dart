import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show LogicalKeyboardKey, SystemNavigator, rootBundle;
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import 'updater.dart';

/// The official GIMIS login page. The user logs in here exactly as on the website;
/// the app never sees or stores the password.
const String kLoginUrl = 'https://gimis.gpsa.go.tz/login';
const Color kGreen = Color(0xFF0B5D1E);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final cached = await loadCachedBundle(); // JS downloaded earlier by the auto-updater
  final script = await buildScript(cached?.files);
  runApp(BinCardApp(script: script, jsHash: cached?.js ?? kJsHash));
}

const _jsFiles = [
  'inject.js',
  'logo-b64.js',
  'xlsx-writer.js',
  'xlsx-reader.js',
  'bincard-core.js',
  'content.js',
];

/// One user-script = inject.js (captures the GIMIS session) + the BIN CARD panel.
/// Uses the freshly downloaded JS when available, otherwise the JS bundled in the app.
Future<String> buildScript(Map<String, String>? over) async {
  Future<String> asset(String name) async =>
      over?[name] ?? await rootBundle.loadString('assets/js/$name');
  final inject = await asset(_jsFiles[0]);
  final libs = [for (final n in _jsFiles.skip(1)) await asset(n)].join('\n;\n');
  return '''(function () {
try {
window.__BINCARD_APP__ = true;
$inject
;
const __bincardBoot = () => { try {
$libs
} catch (e) { console.error('BINCARD boot', e); } };
if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', __bincardBoot); } else { __bincardBoot(); }
} catch (e) { console.error('BINCARD', e); }
})();
''';
}

/// Saves the generated Excel. Phones/tablets: share sheet (Save to Files, Drive, Excel, WhatsApp...).
/// Computers: saved in the Downloads folder and opened.
Future<String> saveXlsx(String name, String b64) async {
  final bytes = base64Decode(b64);
  final safe = name.replaceAll(RegExp(r'[^\w.\-]+'), '_');
  if (Platform.isAndroid || Platform.isIOS) {
    final dir = await getTemporaryDirectory();
    final file = File('${dir.path}/$safe');
    await file.writeAsBytes(bytes, flush: true);
    await Share.shareXFiles(
      [
        XFile(file.path,
            mimeType:
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      ],
      subject: safe,
    );
    return 'shared';
  }
  Directory? dir;
  try {
    dir = await getDownloadsDirectory();
  } catch (_) {}
  dir ??= await getApplicationDocumentsDirectory();
  final file = File('${dir.path}${Platform.pathSeparator}$safe');
  await file.writeAsBytes(bytes, flush: true);
  try {
    if (Platform.isWindows) {
      await Process.run('explorer.exe', [file.path]);
    } else if (Platform.isMacOS) {
      await Process.run('open', [file.path]);
    } else if (Platform.isLinux) {
      await Process.run('xdg-open', [file.path]);
    }
  } catch (_) {}
  return file.path;
}

class BinCardApp extends StatelessWidget {
  const BinCardApp({super.key, required this.script, required this.jsHash});
  final String script;
  final String jsHash;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GPSA BIN CARD',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: kGreen),
      ),
      home: HomePage(script: script, jsHash: jsHash),
    );
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.script, required this.jsHash});
  final String script;
  final String jsHash;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> with WidgetsBindingObserver {
  InAppWebViewController? _controller;
  // page-load progress is a ValueNotifier: only the thin progress bar repaints (a setState here rebuilt the whole screen + WebView ~100x per page load)
  final ValueNotifier<double> _progress = ValueNotifier<double>(0);
  bool _error = false;
  bool _firstLoad = true;
  // browser-style navigation state (only the toolbar buttons repaint)
  final ValueNotifier<bool> _canBack = ValueNotifier<bool>(false);
  final ValueNotifier<bool> _canFwd = ValueNotifier<bool>(false);

  // ---- automatic updates ----
  late String _script = widget.script;
  late String _jsHash = widget.jsHash;
  Timer? _timer;
  bool _updating = false;
  DateTime _lastCheck = DateTime.fromMillisecondsSinceEpoch(0);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future<void>.delayed(const Duration(seconds: 4), _checkUpdates);
    _timer = Timer.periodic(const Duration(hours: 1), (_) => _checkUpdates());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    _progress.dispose();
    _canBack.dispose();
    _canFwd.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _checkUpdates();
  }

  Future<void> _checkUpdates() async {
    if (!updatesEnabled || _updating || !mounted) return;
    if (DateTime.now().difference(_lastCheck) < const Duration(minutes: 5)) return;
    _lastCheck = DateTime.now();
    final remote = await fetchRemote();
    if (remote == null || !mounted) return;

    if (remote.native != kNativeHash) {
      // The app itself changed: download + install the new version.
      await _updateApp(remote);
    } else if (remote.js != _jsHash) {
      // Only the BIN CARD logic changed: silent over-the-air update, no reinstall.
      final b = await downloadJsBundle(remote);
      if (b == null || !mounted) return;
      _script = await buildScript(b.files);
      _jsHash = b.js;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        duration: const Duration(seconds: 12),
        content: const Text('Toleo jipya la BIN CARD limepakuliwa.'),
        action: SnackBarAction(label: 'TUMIA SASA', onPressed: _applyNewScript),
      ));
    }
  }

  Future<void> _applyNewScript() async {
    final c = _controller;
    if (c == null) return;
    await c.removeAllUserScripts();
    await c.addUserScript(
      userScript: UserScript(
        source: _script,
        injectionTime: UserScriptInjectionTime.AT_DOCUMENT_START,
        forMainFrameOnly: true,
      ),
    );
    await c.reload();
  }

  Future<void> _updateApp(RemoteInfo r) async {
    final url = r.nativeUrl;
    if (url == null || !mounted) return;
    _updating = true;
    final progress = ValueNotifier<double?>(null);
    final nav = Navigator.of(context, rootNavigator: true);
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => PopScope(
        canPop: false,
        child: AlertDialog(
          title: const Text('Sasisho jipya linapakuliwa'),
          content: ValueListenableBuilder<double?>(
            valueListenable: progress,
            builder: (_, v, __) => Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (r.notes.isNotEmpty) ...[Text(r.notes), const SizedBox(height: 12)],
                LinearProgressIndicator(value: v, color: kGreen),
                const SizedBox(height: 8),
                Text(v == null ? 'Tafadhali subiri...' : '${(v * 100).round()}%'),
                if (Platform.isAndroid) ...[
                  const SizedBox(height: 8),
                  const Text('Ukiombwa, bonyeza "Install" (na ruhusu "Install unknown apps" mara ya kwanza).',
                      style: TextStyle(fontSize: 12)),
                ],
              ],
            ),
          ),
        ),
      ),
    );
    try {
      await installUpdate(url, (p) => progress.value = p);
      if (nav.canPop()) nav.pop();
    } catch (e) {
      if (nav.canPop()) nav.pop();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Sasisho limeshindwa: $e. Itajaribiwa tena baadaye.')),
        );
      }
    } finally {
      _updating = false;
      _lastCheck = DateTime.now();
    }
  }

  Future<void> _refreshNav() async {
    final c = _controller;
    if (c == null) return;
    try {
      final b = await c.canGoBack();
      final f = await c.canGoForward();
      if (!mounted) return;
      _canBack.value = b;
      _canFwd.value = f;
    } catch (_) {}
  }

  Future<void> _goBack() async {
    final c = _controller;
    if (c != null && await c.canGoBack()) await c.goBack();
  }

  Future<void> _goForward() async {
    final c = _controller;
    if (c != null && await c.canGoForward()) await c.goForward();
  }

  /// Reload the page that is open now (GIMIS keeps the session). If nothing has loaded yet, open the login page.
  Future<void> _reload() async {
    final c = _controller;
    if (c == null) return;
    setState(() => _error = false);
    _progress.value = 0;
    WebUri? u;
    try {
      u = await c.getUrl();
    } catch (_) {}
    if (u == null || u.toString().isEmpty || u.toString() == 'about:blank') {
      setState(() => _firstLoad = true);
      await c.loadUrl(urlRequest: URLRequest(url: WebUri(kLoginUrl)));
    } else {
      await c.reload();
    }
  }

  Widget _navButton(IconData icon, String tip, ValueListenable<bool> enabled, VoidCallback onTap) {
    return ValueListenableBuilder<bool>(
      valueListenable: enabled,
      builder: (_, on, __) => IconButton(
        tooltip: tip,
        icon: Icon(icon),
        iconSize: 22,
        visualDensity: VisualDensity.compact,
        color: kGreen,
        disabledColor: const Color(0x4D0B5D1E),
        onPressed: on ? onTap : null,
      ),
    );
  }

  /// Thin browser-style bar, always visible on every screen: Back, Forward, Reload (Stop while loading).
  Widget _buildToolbar() {
    return Container(
      height: 42,
      decoration: const BoxDecoration(
        color: Color(0xFFF1F6F2),
        border: Border(bottom: BorderSide(color: Color(0x1F0B5D1E))),
      ),
      child: Row(
        children: [
          const SizedBox(width: 4),
          _navButton(Icons.arrow_back_rounded, 'Back', _canBack, _goBack),
          _navButton(Icons.arrow_forward_rounded, 'Forward', _canFwd, _goForward),
          ValueListenableBuilder<double>(
            valueListenable: _progress,
            builder: (_, p, __) {
              final loading = p > 0 && p < 1 && !_error;
              return IconButton(
                tooltip: loading ? 'Stop' : 'Reload',
                icon: Icon(loading ? Icons.close_rounded : Icons.refresh_rounded),
                iconSize: 22,
                visualDensity: VisualDensity.compact,
                color: kGreen,
                onPressed: () {
                  if (loading) {
                    _controller?.stopLoading();
                  } else {
                    _reload();
                  }
                },
              );
            },
          ),
          const Spacer(),
          const Padding(
            padding: EdgeInsets.only(right: 12),
            child: Text(
              'Powered By e-LAPS',
              style: TextStyle(fontSize: 9, letterSpacing: 0.8, color: Color(0x660B5D1E)),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final c = _controller;
        if (c != null && await c.canGoBack()) {
          await c.goBack();
        } else {
          SystemNavigator.pop();
        }
      },
      child: CallbackShortcuts(
      bindings: <ShortcutActivator, VoidCallback>{
        const SingleActivator(LogicalKeyboardKey.arrowLeft, alt: true): _goBack,
        const SingleActivator(LogicalKeyboardKey.arrowRight, alt: true): _goForward,
        const SingleActivator(LogicalKeyboardKey.f5): _reload,
        const SingleActivator(LogicalKeyboardKey.keyR, control: true): _reload,
      },
      child: Focus(
      autofocus: true,
      child: Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Column(
          children: [
            _buildToolbar(),
            Expanded(
        child: Stack(
          children: [
            InAppWebView(
              initialUrlRequest: URLRequest(url: WebUri(kLoginUrl)),
              initialUserScripts: UnmodifiableListView<UserScript>([
                UserScript(
                  source: _script,
                  injectionTime: UserScriptInjectionTime.AT_DOCUMENT_START,
                  forMainFrameOnly: true,
                ),
              ]),
              initialSettings: InAppWebViewSettings(
                javaScriptEnabled: true,
                supportZoom: false,
                thirdPartyCookiesEnabled: true,
                isInspectable: kDebugMode,
              ),
              onWebViewCreated: (c) {
                _controller = c;
                c.addJavaScriptHandler(
                  handlerName: 'saveXlsx',
                  callback: (args) async {
                    try {
                      return await saveXlsx(args[0] as String, args[1] as String);
                    } catch (e) {
                      return 'error: $e';
                    }
                  },
                );
              },
              onProgressChanged: (c, p) {
                if (mounted) _progress.value = p / 100;
              },
              onUpdateVisitedHistory: (c, u, isReload) => _refreshNav(),
              onLoadStop: (c, u) {
                _refreshNav();
                if (mounted) {
                  setState(() {
                    _error = false;
                    _firstLoad = false;
                  });
                }
              },
              onReceivedError: (c, request, error) {
                if (request.isForMainFrame == true && mounted) {
                  setState(() => _error = true);
                }
              },
            ),
            ValueListenableBuilder<double>(
              valueListenable: _progress,
              builder: (context, p, _) => (p < 1 && !_error)
                  ? LinearProgressIndicator(
                      value: p,
                      minHeight: 3,
                      color: kGreen,
                      backgroundColor: Colors.transparent,
                    )
                  : const SizedBox.shrink(),
            ),
            if (_firstLoad && !_error)
              Positioned.fill(
                child: Container(
                  color: Colors.white,
                  alignment: Alignment.center,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(22),
                        child: Image.asset('assets/icon/icon.png',
                            width: 130, height: 130),
                      ),
                      const SizedBox(height: 22),
                      const CircularProgressIndicator(color: kGreen),
                      const SizedBox(height: 14),
                      const Text('Connecting to GIMIS...',
                          style: TextStyle(color: kGreen, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 28),
                      const Text('Powered By e-LAPS',
                          style: TextStyle(fontSize: 9, letterSpacing: 0.8, color: Color(0x660B5D1E))),
                    ],
                  ),
                ),
              ),
            if (_error)
              Positioned.fill(
                child: Container(
                  color: Colors.white,
                  alignment: Alignment.center,
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.wifi_off_rounded, size: 64, color: kGreen),
                      const SizedBox(height: 14),
                      const Text('Cannot reach GIMIS',
                          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 6),
                      const Text('Check your internet connection and try again.',
                          textAlign: TextAlign.center),
                      const SizedBox(height: 18),
                      FilledButton.icon(
                        style: FilledButton.styleFrom(backgroundColor: kGreen),
                        onPressed: _reload,
                        icon: const Icon(Icons.refresh),
                        label: const Text('Try again'),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
            ),
          ],
        ),
      ),
      ),
      ),
      ),
    );
  }
}
