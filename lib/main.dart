import 'dart:collection';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show SystemNavigator, rootBundle;
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

/// The official GIMIS login page. The user logs in here exactly as on the website;
/// the app never sees or stores the password.
const String kLoginUrl = 'https://gimis.gpsa.go.tz/login';
const Color kGreen = Color(0xFF0B5D1E);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final script = await _buildScript();
  runApp(BinCardApp(script: script));
}

/// One user-script = inject.js (captures the GIMIS session) + the BIN CARD panel.
/// The same JavaScript that powers the Chrome extension, so both behave the same.
Future<String> _buildScript() async {
  Future<String> asset(String name) => rootBundle.loadString('assets/js/$name');
  final inject = await asset('inject.js');
  final libs = [
    await asset('logo-b64.js'),
    await asset('xlsx-writer.js'),
    await asset('xlsx-reader.js'),
    await asset('bincard-core.js'),
    await asset('content.js'),
  ].join('\n;\n');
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
  const BinCardApp({super.key, required this.script});
  final String script;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GPSA BIN CARD',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: kGreen),
      ),
      home: HomePage(script: script),
    );
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.script});
  final String script;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  InAppWebViewController? _controller;
  double _progress = 0;
  bool _error = false;
  bool _firstLoad = true;

  void _reload() {
    setState(() {
      _error = false;
      _firstLoad = true;
      _progress = 0;
    });
    _controller?.loadUrl(urlRequest: URLRequest(url: WebUri(kLoginUrl)));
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
      child: Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Stack(
          children: [
            InAppWebView(
              initialUrlRequest: URLRequest(url: WebUri(kLoginUrl)),
              initialUserScripts: UnmodifiableListView<UserScript>([
                UserScript(
                  source: widget.script,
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
                if (mounted) setState(() => _progress = p / 100);
              },
              onLoadStop: (c, u) {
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
            if (_progress < 1 && !_error)
              LinearProgressIndicator(
                value: _progress,
                minHeight: 3,
                color: kGreen,
                backgroundColor: Colors.transparent,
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
      ),
    );
  }
}
