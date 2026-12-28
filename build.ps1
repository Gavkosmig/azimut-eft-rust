param(
    [string]$Iscc = "ISCC.exe",
    [switch]$Package,
    [switch]$CheckUI
)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    $kit=Join-Path $env:LOCALAPPDATA 'AzimutRustTools'
    if (Test-Path "$kit\cargo\bin\rustup.exe") {
        $env:RUSTUP_HOME="$kit\rustup"
        $env:CARGO_HOME="$kit\cargo"
        $env:PATH="$kit\mingw64\bin;$kit\cargo\bin;"+$env:PATH
        if (Test-Path "$kit\manual\bin\rustc.exe") {$env:PATH="$kit\manual\bin;"+$env:PATH}
    }
    $sysroot=rustc --print sysroot
    if ($LASTEXITCODE) {throw 'Rust not found'}
    $gnu=($sysroot -like '*windows-gnu') -or ((rustc -vV) -match 'host: x86_64-pc-windows-gnu')
    if ($gnu) {
        $env:PATH+=";$sysroot\lib\rustlib\x86_64-pc-windows-gnu\bin\self-contained"
        $env:CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER='x86_64-w64-mingw32-gcc.exe'
    }
    if (!$env:CARGO_TARGET_DIR) {$env:CARGO_TARGET_DIR=Join-Path $PWD 'target'}
    $output=Join-Path $env:CARGO_TARGET_DIR 'release'
    New-Item -ItemType Directory -Force obj,dist | Out-Null
    $link=@()
    if (Get-Command windres.exe -ErrorAction SilentlyContinue) {
        windres.exe --preprocessor="$env:windir\system32\more.com" -i app.rc -O coff -o obj/app.o
        if ($LASTEXITCODE) {throw 'Icon compilation failed'}
        $link=@('--','-C',"link-arg=obj/app.o")
    }
    cargo rustc --locked --release @link
    if ($LASTEXITCODE) {throw 'Build failed'}
    $stage=New-Item -ItemType Directory -Path (Join-Path $PWD ('obj\bundle-'+[guid]::NewGuid().ToString('N')))
    Copy-Item "$output\azimut-rust.exe" "$stage\AzimutRust.exe"
    if ($gnu) {
        $loader=Get-ChildItem "$output\build" -Recurse -Filter WebView2Loader.dll |
          Where-Object { $_.Directory.Name -eq 'x64' -and $_.FullName -like '*webview2-com-sys*' } |
          Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (!$loader) {throw 'x64 WebView2Loader.dll missing'}
        Copy-Item -LiteralPath $loader.FullName -Destination $stage
        $env:PATH="$stage;"+$env:PATH
    }
    Copy-Item ui,assets,README.md,NOTICE.txt -Destination $stage -Recurse
    New-Item -ItemType Directory -Force "$stage\previews" | Out-Null
    Copy-Item previews/board.png,previews/mini.png -Destination "$stage\previews"
    Set-Content "$stage\portable.flag" -Encoding ASCII -Value 'Azimut Rust'
    cargo test --locked --release
    if ($LASTEXITCODE) {throw 'Unit tests failed'}
    if ($CheckUI) {
        $qa=Join-Path $PWD ('obj\smoke-'+[guid]::NewGuid().ToString('N'))
        Copy-Item -LiteralPath $stage.FullName -Destination $qa -Recurse
        Copy-Item tests/smoke.js "$qa\ui\smoke.js"
        $html=Get-Content ui/index.html -Raw
        $html.Replace('</body>','<script src="smoke.js"></script></body>') | Set-Content "$qa\ui\index.html" -Encoding utf8NoBOM
        $p=Start-Process -FilePath "$qa\AzimutRust.exe" -WorkingDirectory $qa -PassThru -WindowStyle Hidden -ArgumentList '--smoke'
        if (!$p.WaitForExit(55000)) {throw "UI test timed out: $qa"}
        $report=Get-Content "$qa\QA\results.json" -Raw | ConvertFrom-Json
        if (!$report.complete -or $report.errors.Count -or $p.ExitCode) {throw ($report|ConvertTo-Json)}
        "UI checks passed: $($report.checks.Count) in $qa"
    }
    $run=New-Item -ItemType Directory -Force -Path .\dist\Azimut-Rust
    Copy-Item "$stage\*" -Destination $run -Recurse -Force
    if ($Package) {
        Compress-Archive -Path "$stage\*" -DestinationPath .\dist\Azimut-Rust-1.8.0-Portable.zip -Force
        & $Iscc '/Qp' "/DBundle=$stage" .\setup.iss
        if ($LASTEXITCODE) {throw 'Setup failed'}
        Get-Item .\dist\Azimut-Rust-1.8.0-Setup.exe,.\dist\Azimut-Rust-1.8.0-Portable.zip | ForEach-Object {
            (Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant()+'  '+$_.Name
        } | Set-Content .\dist\SHA256SUMS.txt -Encoding ASCII
    }
    "$run\AzimutRust.exe"
} finally {Pop-Location}
