[Setup]
AppId={{FC01815D-8974-461C-AF77-E45D0C224519}
AppName=Азимут Rust
AppVersion=1.2.2
AppPublisher=Gavkosmig
DefaultDirName={localappdata}\Programs\AzimutRust
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=Azimut-Rust-1.2.2-Setup
UninstallDisplayIcon={app}\AzimutRust.exe
SetupIconFile=assets\Navigator.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
MinVersion=10.0
ArchitecturesAllowed=x64compatible
CloseApplications=no

[Languages]
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"

[Tasks]
Name: "desktopicon"; Description: "Создать ярлык на рабочем столе"; Flags: unchecked

[Files]
Source: "{#Bundle}\*"; DestDir: "{app}"; Excludes: "portable.flag,Data\*,QA\*"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Азимут Rust"; Filename: "{app}\AzimutRust.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\Азимут Rust"; Filename: "{app}\AzimutRust.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\AzimutRust.exe"; Description: "Запустить Азимут Rust"; Flags: nowait postinstall skipifsilent
