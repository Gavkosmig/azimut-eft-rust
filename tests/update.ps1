param(
    [Parameter(Mandatory)][string]$PreviousZip,
    [Parameter(Mandatory)][string]$NewZip,
    [string]$Iscc
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot
$work = New-Item -ItemType Directory -Path (Join-Path $repo ('obj\update test ' + [guid]::NewGuid().ToString('N')))
$root = Join-Path $work 'Азимут Rust'
$helper = Get-Content -Raw -LiteralPath (Join-Path $repo 'src\apply-update.ps1')
$package = Join-Path $work 'upgrade.zip'
$failed = Join-Path $work 'failed.txt'
$exe = Join-Path $root 'AzimutRust.exe'
$version = [Diagnostics.FileVersionInfo]::GetVersionInfo((Join-Path $repo 'dist\Azimut-Rust\AzimutRust.exe')).ProductVersion
Expand-Archive -LiteralPath $PreviousZip -DestinationPath $root
Copy-Item -LiteralPath $NewZip -Destination $package
$null = New-Item -ItemType Directory -Path (Join-Path $root 'Data')
$profile = Join-Path $root 'Data\profile.json'
Set-Content -LiteralPath $profile -Value '{"keep":true}'
$original = (Get-FileHash $exe).Hash
$before = (Get-FileHash $profile).Hash

function Invoke-UpdateHelper([string]$file, [string]$digest, [bool]$portable) {
    $run = [Diagnostics.ProcessStartInfo]::new()
    $run.FileName = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $run.CreateNoWindow = $true
    $run.UseShellExecute = $false
    $run.WorkingDirectory = $work.FullName
    foreach ($arg in '-NoLogo','-NoProfile','-NonInteractive','-Command',$helper) { $run.ArgumentList.Add($arg) }
    $run.Environment['AZ_ROOT'] = $root
    $run.Environment['AZ_PARENT'] = '2147483647'
    $run.Environment['AZ_FILE'] = $file
    $run.Environment['AZ_HASH'] = $digest
    $run.Environment['AZ_VERSION'] = $version
    $run.Environment['AZ_RESTART'] = '0'
    $run.Environment['AZ_PORTABLE'] = [int]$portable
    $p = [Diagnostics.Process]::Start($run)
    if (!$p.WaitForExit(60000)) { throw 'Timeout' }
    return $p.ExitCode
}
function Assert-Unchanged {
    if ((Get-FileHash $exe).Hash -ne $original -or (Get-FileHash $profile).Hash -ne $before) {
        throw 'Changed executable or profile during failed update'
    }
}
function Assert-Updated {
    if ((Get-FileHash $profile).Hash -ne $before -or
        [Diagnostics.FileVersionInfo]::GetVersionInfo($exe).ProductVersion -ne $version -or
        (Test-Path -LiteralPath $failed)) { throw 'Unexpected result' }
}
if (!(Invoke-UpdateHelper $package ('0' * 64) $true) -or (Get-Content $failed) -ne 'Invalid package digest') {
    throw 'Digest verification failed'
}
Assert-Unchanged
'Rejected bad digest'
$digest = (Get-FileHash $package).Hash
$lock = [IO.File]::OpenRead((Join-Path $root 'ui/app.js'))
try {
    if (!(Invoke-UpdateHelper $package $digest $true)) { throw 'Replaced locked file' }
    Assert-Unchanged
    'Locked file rollback: ' + (Get-Content $failed)
} finally { $lock.Dispose() }
if (Invoke-UpdateHelper $package $digest $true) { throw (Get-Content $failed) }
Assert-Updated
'Portable update preserved profile'
if ($Iscc) {
    # Exercise silent Inno Setup arguments without touching the actual installation or its registry keys.
    $bundle = Join-Path $work 'bundle'
    Expand-Archive -LiteralPath $NewZip -DestinationPath $bundle
    $root = Join-Path $work 'Установленная версия'
    $exe = Join-Path $root 'AzimutRust.exe'
    Expand-Archive -LiteralPath $PreviousZip -DestinationPath $root
    Remove-Item -LiteralPath (Join-Path $root 'portable.flag')
    $iss = Join-Path $work 'test.iss'
    $installer = Join-Path $work 'fixture.exe'
    @"
[Setup]
AppName=Azimut update test
AppVersion=$version
AppId=AzimutLocalTest-$([guid]::NewGuid())
DefaultDirName=$root
Uninstallable=no
CreateUninstallRegKey=no
PrivilegesRequired=lowest
CloseApplications=no
OutputDir=$work
OutputBaseFilename=fixture
Compression=none
[Files]
Source: "$bundle\*"; DestDir: "{app}"; Excludes: "portable.flag"; Flags: ignoreversion recursesubdirs
"@ | Set-Content -LiteralPath $iss -Encoding utf8BOM
    & $Iscc '/Q' $iss
    if ($LASTEXITCODE) {throw 'Failed to build isolated installer'}
    if (Invoke-UpdateHelper $installer (Get-FileHash $installer).Hash $false) {throw (Get-Content $failed)}
    Assert-Updated
    'Silent install updated isolated app directory'
}
