import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:url_launcher/url_launcher.dart';

/// Injected by the GitHub build (--dart-define). Empty/"dev" on a local run => updates are off.
const String kNativeHash = String.fromEnvironment('NATIVE_HASH', defaultValue: 'dev');
const String kJsHash = String.fromEnvironment('JS_HASH', defaultValue: 'dev');
const String kRepo = String.fromEnvironment('GITHUB_REPO');

bool get updatesEnabled => kRepo.isNotEmpty && kNativeHash != 'dev';
String get _feed => 'https://github.com/$kRepo/releases/download/latest';

/// What the latest GitHub build says (version.json).
class RemoteInfo {
  RemoteInfo(this.native, this.js, this.notes, this.apk, this.windows, this.macos);
  final String native, js, notes;
  final String? apk, windows, macos;

  factory RemoteInfo.fromJson(Map<String, dynamic> j) => RemoteInfo(
        '${j['native']}',
        '${j['js']}',
        '${j['notes'] ?? ''}',
        j['apk'] as String?,
        j['windows'] as String?,
        j['macos'] as String?,
      );

  String? get nativeUrl => Platform.isAndroid
      ? apk
      : Platform.isWindows
          ? windows
          : macos;
}

/// JavaScript downloaded earlier (over-the-air), valid only for the same native build.
class CachedBundle {
  CachedBundle(this.js, this.files);
  final String js;
  final Map<String, String> files;
}

Future<File> _cacheFile() async {
  final d = await getApplicationSupportDirectory();
  return File('${d.path}${Platform.pathSeparator}js-bundle.json');
}

Future<CachedBundle?> loadCachedBundle() async {
  if (!updatesEnabled) return null;
  try {
    final f = await _cacheFile();
    if (!await f.exists()) return null;
    final j = jsonDecode(await f.readAsString()) as Map<String, dynamic>;
    if ('${j['native']}' != kNativeHash) return null; // app was updated: bundled JS is newer
    final files = (j['files'] as Map).map((k, v) => MapEntry('$k', '$v'));
    return CachedBundle('${j['js']}', files);
  } catch (_) {
    return null;
  }
}

Future<RemoteInfo?> fetchRemote() async {
  if (!updatesEnabled) return null;
  try {
    final r = await http
        .get(Uri.parse('$_feed/version.json'), headers: {'Cache-Control': 'no-cache'})
        .timeout(const Duration(seconds: 20));
    if (r.statusCode != 200) return null;
    return RemoteInfo.fromJson(jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>);
  } catch (_) {
    return null;
  }
}

/// Downloads the new JavaScript. Returns the new bundle, or null when it can't be used.
Future<CachedBundle?> downloadJsBundle(RemoteInfo remote) async {
  try {
    final r = await http
        .get(Uri.parse('$_feed/js-bundle.json'), headers: {'Cache-Control': 'no-cache'})
        .timeout(const Duration(seconds: 60));
    if (r.statusCode != 200) return null;
    final text = utf8.decode(r.bodyBytes);
    final j = jsonDecode(text) as Map<String, dynamic>;
    if ('${j['native']}' != kNativeHash || '${j['js']}' != remote.js) return null;
    final files = (j['files'] as Map).map((k, v) => MapEntry('$k', '$v'));
    if (files.isEmpty) return null;
    final f = await _cacheFile();
    await f.writeAsString(text, flush: true);
    return CachedBundle(remote.js, files);
  } catch (_) {
    return null;
  }
}

Future<void> _download(String url, File out, void Function(double?) onProgress) async {
  final client = http.Client();
  try {
    final res = await client
        .send(http.Request('GET', Uri.parse(url)))
        .timeout(const Duration(seconds: 30));
    if (res.statusCode != 200) throw Exception('HTTP ${res.statusCode}');
    final total = res.contentLength ?? 0;
    var got = 0;
    final sink = out.openWrite();
    await for (final chunk in res.stream) {
      got += chunk.length;
      sink.add(chunk);
      onProgress(total > 0 ? got / total : null);
    }
    await sink.flush();
    await sink.close();
  } finally {
    client.close();
  }
}

/// Android: downloads the APK and opens the system installer (one tap to confirm).
/// Windows: downloads the zip, replaces the app files and restarts it.
/// macOS: opens the download in the browser.
Future<void> installUpdate(String url, void Function(double?) onProgress) async {
  if (Platform.isMacOS || Platform.isLinux) {
    await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    return;
  }
  final tmp = await getTemporaryDirectory();
  final sep = Platform.pathSeparator;
  final file = File('${tmp.path}$sep${Platform.isAndroid ? 'GPSA-BIN-CARD-update.apk' : 'GPSA-BIN-CARD-update.zip'}');
  if (await file.exists()) await file.delete();
  await _download(url, file, onProgress);

  if (Platform.isAndroid) {
    final r = await OpenFilex.open(file.path,
        type: 'application/vnd.android.package-archive');
    if (r.type != ResultType.done) throw Exception(r.message);
    return;
  }

  // Windows
  final exe = Platform.resolvedExecutable;
  final dir = File(exe).parent.path;
  final x = '${tmp.path}${sep}gpsa_update_x';
  final bat = File('${tmp.path}${sep}gpsa_update.bat');
  await bat.writeAsString([
    '@echo off',
    'ping -n 4 127.0.0.1 >nul',
    'rmdir /s /q "$x" 2>nul',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath \'${file.path}\' -DestinationPath \'$x\' -Force"',
    'xcopy "$x\\*" "$dir\\" /E /Y /I /Q',
    'start "" "$exe"',
  ].join('\r\n'));
  await Process.start('cmd.exe', ['/c', bat.path], mode: ProcessStartMode.detached);
  await Future<void>.delayed(const Duration(milliseconds: 500));
  exit(0);
}
