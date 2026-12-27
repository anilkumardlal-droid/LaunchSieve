[Setup]
AppId=LaunchSieve.Desktop.Preview
AppName=LaunchSieve Preview
AppVersion=1.1.0-alpha.3
AppPublisher=LaunchSieve contributors
AppPublisherURL=https://launchsieve.pages.dev/
SetupArchitecture=x64
MinVersion=10.0.19041
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\LaunchSieve Preview
DisableProgramGroupPage=yes
OutputDir=out
OutputBaseFilename=LaunchSieve-1.1.0-alpha.3-x64-Setup
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\node.exe
CloseApplications=yes
RestartApplications=no
[Files]
Source: "payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{userdesktop}\LaunchSieve Preview"; Filename: "{app}\node.exe"; Parameters: """{app}\desktop.mjs"""; WorkingDir: "{app}"; Flags: runminimized
Name: "{userprograms}\LaunchSieve Preview"; Filename: "{app}\node.exe"; Parameters: """{app}\desktop.mjs"""; WorkingDir: "{app}"; Flags: runminimized
[Run]
Filename: "{app}\node.exe"; Parameters: """{app}\desktop.mjs"""; WorkingDir: "{app}"; Description: "Open LaunchSieve"; Flags: nowait postinstall skipifsilent runminimized
