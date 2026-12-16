import 'dart:io';

/// The publisher name shown everywhere this software shows a publisher.
const String kPublisher = 'John Chambala James';

/// Same AppId as installer/bincard.iss (Inno Setup adds "_is1" to the registry key name).
const String _uninstallKey =
    r'HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\{7B0C4E5A-2D2E-4B8A-9B7B-5C3D6A1F9E10}_is1';

/// Windows only. People who installed an older version still have the old publisher in
/// Settings > Apps > Installed apps (it is written once by the installer). After the app
/// is updated, this fixes that entry so the publisher reads "John Chambala James" for them too.
/// It never creates anything: if the app was not installed with Setup.exe, nothing happens.
Future<void> ensurePublisher() async {
  if (!Platform.isWindows) return;
  try {
    final q = await Process.run('reg', ['query', _uninstallKey, '/v', 'Publisher']);
    if (q.exitCode != 0) return; // not installed with Setup.exe: nothing to fix
    if ('${q.stdout}'.contains(kPublisher)) return; // already correct
    await Process.run('reg', [
      'add',
      _uninstallKey,
      '/v',
      'Publisher',
      '/t',
      'REG_SZ',
      '/d',
      kPublisher,
      '/f',
    ]);
  } catch (_) {}
}
