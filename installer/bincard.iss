; Single-file Windows installer for GPSA BIN CARD (built by GitHub Actions with Inno Setup).
; Installs per-user (no administrator rights needed) so the in-app auto-update can keep working.
#ifndef AppVer
  #define AppVer "1.0.0"
#endif
#define AppName "GPSA BIN CARD"
#define AppExe "bincard_app.exe"

[Setup]
AppId={{7B0C4E5A-2D2E-4B8A-9B7B-5C3D6A1F9E10}
AppName={#AppName}
AppVersion={#AppVer}
AppPublisher=John Chambala James
AppCopyright=Copyright (C) John Chambala James
VersionInfoCompany=John Chambala James
VersionInfoCopyright=Copyright (C) John Chambala James
VersionInfoDescription=GPSA BIN CARD Setup
VersionInfoProductName=GPSA BIN CARD
DefaultDirName={autopf}\GPSA BIN CARD
DefaultGroupName=GPSA BIN CARD
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\installer-out
OutputBaseFilename=GPSA-BIN-CARD-Setup
SetupIconFile=..\windows\runner\resources\app_icon.ico
UninstallDisplayIcon={app}\{#AppExe}
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: checkedonce

[Files]
Source: "..\build\windows\x64\runner\Release\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
#ifexist "MicrosoftEdgeWebview2Setup.exe"
Source: "MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall
#endif

[Icons]
Name: "{autoprograms}\GPSA BIN CARD"; Filename: "{app}\{#AppExe}"
Name: "{autodesktop}\GPSA BIN CARD"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
#ifexist "MicrosoftEdgeWebview2Setup.exe"
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Installing WebView2 (needed to show GIMIS)..."; Check: WebView2Missing; Flags: waituntilterminated
#endif
Filename: "{app}\{#AppExe}"; Description: "Open GPSA BIN CARD"; Flags: nowait postinstall skipifsilent

[Code]
function WebView2Missing: Boolean;
var
  pv: String;
begin
  Result := not (
    (RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', pv) and (pv <> '') and (pv <> '0.0.0.0')) or
    (RegQueryStringValue(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', pv) and (pv <> '') and (pv <> '0.0.0.0'))
  );
end;
