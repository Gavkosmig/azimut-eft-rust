# Embedded in the application. The Rust host supplies paths and the expected digest.
$ErrorActionPreference = 'Stop'
$env:PSModulePath = $PSHOME + '\Modules'
$root = $env:AZ_ROOT
$package = $env:AZ_FILE
$exe = Join-Path $root 'AzimutRust.exe'
$failure = Join-Path ([IO.Path]::GetDirectoryName($package)) 'failed.txt'
$portable = $env:AZ_PORTABLE -eq '1'
$restart = $env:AZ_RESTART -eq '1'

function Install-Portable([IO.Stream]$stream) {
    Add-Type -AssemblyName System.IO.Compression
    $work = Join-Path $root ('.azimut-' + [guid]::NewGuid().ToString('N'))
    $stage = Join-Path $work 'stage'
    $backup = Join-Path $work 'backup'
    $files = @{}
    $undo = [Collections.Stack]::new()
    $retain = $false
    try {
        $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Read, $true)
        try {
            $total = 0L
            foreach ($entry in $archive.Entries) {
                $name = $entry.FullName.Replace('\','/')
                if ($name -notmatch '^(?:(?:ui|assets|previews)/.+|AzimutRust\.exe|WebView2Loader\.dll|portable\.flag|README\.md|NOTICE\.txt)$' -or
                    $name -match '[:\x00-\x1f]|(^|/)\.{1,2}(/|$)|[. ](/|$)|//' -or $files.ContainsKey($name)) {
                    throw 'Unexpected archive entry'
                }
                $total += $entry.Length
                if ($total -gt 536870912 -or $files.Count -gt 5000) { throw 'Archive too large' }
                $newFile = Join-Path $stage $name
                $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($newFile))
                $output = [IO.File]::Open($newFile, [IO.FileMode]::CreateNew)
                try {
                    $inputStream = $entry.Open()
                    try { $inputStream.CopyTo($output) } finally { $inputStream.Dispose() }
                } finally { $output.Dispose() }
                $files[$name] = $newFile
            }
        } finally { $archive.Dispose() }
        foreach ($name in 'AzimutRust.exe','portable.flag','ui/index.html','ui/app.js','assets/maps/catalog.txt') {
            if (!$files.ContainsKey($name)) { throw 'Incomplete archive' }
        }
        if ([Diagnostics.FileVersionInfo]::GetVersionInfo($files['AzimutRust.exe']).ProductVersion -ne $env:AZ_VERSION) {
            throw 'Unexpected application version'
        }
        # Only replace files shipped in the archive. Keep Data and unrelated files intact.
        foreach ($name in $files.Keys) {
            $target = Join-Path $root $name
            $old = Join-Path $backup $name
            $folder = [IO.Path]::GetDirectoryName($target)
            for ($dir = $folder; $dir -ne $root; $dir = [IO.Path]::GetDirectoryName($dir)) {
                if (!$dir -or ([IO.Directory]::Exists($dir) -and
                    ([IO.File]::GetAttributes($dir) -band [IO.FileAttributes]::ReparsePoint))) {
                    throw 'Unsafe destination directory'
                }
            }
            $null = [IO.Directory]::CreateDirectory($folder)
            if ([IO.File]::Exists($target)) {
                $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($old))
                [IO.File]::Move($target, $old)
            }
            $undo.Push(@{target=$target;old=$old;placed=$false})
            [IO.File]::Move($files[$name], $target)
            $undo.Peek().placed = $true
        }
    } catch {
        $reason = $_
        while ($undo.Count) {
            $file = $undo.Pop()
            try {
                if ($file.placed) { [IO.File]::Delete($file.target) }
                if ([IO.File]::Exists($file.old)) { [IO.File]::Move($file.old, $file.target) }
            } catch { $retain = $true }
        }
        if ($retain) { throw ('Restore files from ' + $backup) }
        throw $reason
    } finally {
        if (!$retain -and [IO.Directory]::Exists($work)) {
            Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

try {
    $parent = Get-Process -Id ([int]$env:AZ_PARENT) -ErrorAction SilentlyContinue
    if ($parent -and !$parent.WaitForExit(30000)) { throw 'Application did not close' }
    if (Get-Process -Name AzimutRust -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
        $restart = $false
        throw 'Another copy is running'
    }
    if ($portable -ne [IO.File]::Exists((Join-Path $root 'portable.flag'))) { throw 'Installation type changed' }
    if ([version][Diagnostics.FileVersionInfo]::GetVersionInfo($exe).ProductVersion -ge [version]$env:AZ_VERSION) {
        throw 'Application already updated'
    }
    # Keep a read lock from the second SHA-256 check through extraction or setup.
    $stream = [IO.File]::Open($package, 'Open', 'Read', 'Read')
    try {
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
        finally { $sha.Dispose() }
        if ($hash -ne $env:AZ_HASH) {
            throw 'Invalid package digest'
        }
        $stream.Position = 0
        if ($portable) {
            Install-Portable $stream
        } else {
            $argsList = @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/NOCLOSEAPPLICATIONS',
                          '/NORESTARTAPPLICATIONS',('/DIR=' + [char]34 + $root + [char]34))
            $setup = Start-Process -FilePath $package -ArgumentList $argsList -Wait -PassThru -WindowStyle Hidden
            if ($setup.ExitCode -ne 0) { throw ('Setup exit code ' + $setup.ExitCode) }
        }
    } finally { $stream.Dispose() }
    if ([Diagnostics.FileVersionInfo]::GetVersionInfo($exe).ProductVersion -ne $env:AZ_VERSION) {
        throw 'Update not installed'
    }
    [IO.File]::Delete($failure)
    Remove-Item -LiteralPath $package -Force -ErrorAction SilentlyContinue
} catch {
    [IO.File]::WriteAllText($failure, $_.Exception.Message)
    exit 1
} finally {
    if ($restart -and [IO.File]::Exists($exe)) {
        Start-Process -FilePath $exe -WorkingDirectory $root
    }
}
exit 0
