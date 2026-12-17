$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$outputsPath = Join-Path $projectRoot 'outputs'
$keystorePath = Join-Path $projectRoot 'Huzzle.keystore'
$workPath = $null
$storePassword = $null
$keyPassword = $null

function Find-Java {
    $java = Get-Command java.exe -ErrorAction SilentlyContinue
    if ($java) { return $java.Source }

    if ($env:JAVA_HOME) {
        $javaPath = Join-Path $env:JAVA_HOME 'bin\java.exe'
        if (Test-Path -LiteralPath $javaPath -PathType Leaf) { return $javaPath }
    }

    throw 'Java was not found. Install a JDK or set JAVA_HOME, then run this tool again.'
}

function Find-Bundletool([string]$JavaPath) {
    if (-not [string]::IsNullOrWhiteSpace($env:BUNDLETOOL_JAR)) {
        $configuredPath = [IO.Path]::GetFullPath($env:BUNDLETOOL_JAR)
        if (-not (Test-Path -LiteralPath $configuredPath -PathType Leaf)) {
            throw "BUNDLETOOL_JAR does not point to a file: $configuredPath"
        }
        return $configuredPath
    }

    $searchFolders = @(
        (Join-Path $projectRoot 'tools\lib'),
        (Join-Path $env:LOCALAPPDATA 'HuzzleToolbox\bundletool')
    )
    foreach ($folder in $searchFolders) {
        if (-not (Test-Path -LiteralPath $folder -PathType Container)) { continue }
        $candidate = Get-ChildItem -LiteralPath $folder -Filter 'bundletool-all*.jar' -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
        if ($candidate) { return $candidate.FullName }
    }

    Write-Host 'Downloading Google bundletool for AAB to APK generation...' -ForegroundColor Cyan
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $release = Invoke-RestMethod `
            -Uri 'https://api.github.com/repos/google/bundletool/releases/latest' `
            -Headers @{ 'User-Agent' = 'Huzzle-APK-Builder' }
        $asset = $release.assets |
            Where-Object { $_.name -match '^bundletool-all-.*\.jar$' } |
            Select-Object -First 1
        if (-not $asset) { throw 'The latest Google bundletool release did not contain its command-line JAR.' }

        $cacheFolder = Join-Path $env:LOCALAPPDATA 'HuzzleToolbox\bundletool'
        New-Item -ItemType Directory -Path $cacheFolder -Force | Out-Null
        $downloadPath = Join-Path $cacheFolder $asset.name
        Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $downloadPath -UseBasicParsing
        if (-not (Test-Path -LiteralPath $downloadPath -PathType Leaf) -or
            (Get-Item -LiteralPath $downloadPath).Length -lt 1000000) {
            Remove-Item -LiteralPath $downloadPath -Force -ErrorAction SilentlyContinue
            throw 'The bundletool download was incomplete.'
        }
        return $downloadPath
    } catch {
        throw "Could not get Google's bundletool. Check your internet connection, or download bundletool-all.jar from https://github.com/google/bundletool/releases and put it in tools\lib. Details: $($_.Exception.Message)"
    }
}

function Read-Secret([string]$Prompt) {
    return Read-Host -Prompt $Prompt -AsSecureString
}

function Write-SecretFile([Security.SecureString]$Secret, [string]$Path) {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secret)
    try {
        $plainText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        $utf8NoBom = New-Object -TypeName System.Text.UTF8Encoding -ArgumentList $false
        [IO.File]::WriteAllText($Path, $plainText, $utf8NoBom)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
}

function Select-OutputFolder {
    if (-not (Test-Path -LiteralPath $outputsPath -PathType Container)) {
        throw "The outputs folder does not exist: $outputsPath"
    }

    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = 'Select a release version folder inside outputs.'
    $dialog.ShowNewFolderButton = $false
    $dialog.SelectedPath = $outputsPath
    try {
        if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return $null }
        return [IO.Path]::GetFullPath($dialog.SelectedPath)
    } finally {
        $dialog.Dispose()
    }
}

function Select-Bundle([string]$Folder) {
    $bundles = @(Get-ChildItem -LiteralPath $Folder -Filter '*.aab' -File | Sort-Object Name)
    if ($bundles.Count -eq 0) { throw "No .aab file was found in $Folder" }
    if ($bundles.Count -eq 1) { return $bundles[0] }

    Write-Host 'More than one AAB was found. Choose the bundle to build:' -ForegroundColor Yellow
    for ($index = 0; $index -lt $bundles.Count; $index++) {
        Write-Host ('  {0}. {1}' -f ($index + 1), $bundles[$index].Name)
    }
    $selection = 0
    $answer = Read-Host 'Bundle number'
    if (-not [int]::TryParse($answer, [ref]$selection) -or
        $selection -lt 1 -or $selection -gt $bundles.Count) {
        throw 'That bundle selection is not valid.'
    }
    return $bundles[$selection - 1]
}

try {
    Write-Host 'Huzzle AAB to APK builder' -ForegroundColor Cyan
    Write-Host 'Select a version folder under outputs. The APK will be saved beside its AAB.'
    $outputFolder = Select-OutputFolder
    if (-not $outputFolder) {
        Write-Host 'Cancelled.' -ForegroundColor Yellow
        exit 0
    }

    $outputParent = [IO.Directory]::GetParent($outputFolder)
    if (-not $outputParent -or
        -not [string]::Equals($outputParent.FullName, [IO.Path]::GetFullPath($outputsPath), [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Select one version folder directly inside the project outputs folder.'
    }

    $bundle = Select-Bundle $outputFolder
    $apkPath = [IO.Path]::ChangeExtension($bundle.FullName, '.apk')
    if (Test-Path -LiteralPath $apkPath -PathType Leaf) {
        $overwrite = Read-Host "$(Split-Path -Leaf $apkPath) already exists. Overwrite it? (y/N)"
        if ($overwrite -notmatch '^(y|yes)$') {
            Write-Host 'Cancelled. The existing APK was kept.' -ForegroundColor Yellow
            exit 0
        }
    }

    if (-not (Test-Path -LiteralPath $keystorePath -PathType Leaf)) {
        Add-Type -AssemblyName System.Windows.Forms
        $keystoreDialog = New-Object System.Windows.Forms.OpenFileDialog
        $keystoreDialog.Title = 'Select the release signing keystore'
        $keystoreDialog.Filter = 'Android keystores (*.keystore;*.jks)|*.keystore;*.jks|All files (*.*)|*.*'
        $keystoreDialog.CheckFileExists = $true
        try {
            if ($keystoreDialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
                Write-Host 'Cancelled.' -ForegroundColor Yellow
                exit 0
            }
            $keystorePath = $keystoreDialog.FileName
        } finally {
            $keystoreDialog.Dispose()
        }
    }

    $keyAlias = (Read-Host 'Release key alias').Trim()
    if ([string]::IsNullOrWhiteSpace($keyAlias)) { throw 'A signing key alias is required.' }
    $storePassword = Read-Secret 'Keystore password'
    $keyPassword = Read-Secret 'Key password (press Enter if it matches the keystore password)'

    $javaPath = Find-Java
    $bundletoolPath = Find-Bundletool $javaPath
    $versionOutput = & $javaPath -jar $bundletoolPath version 2>&1
    if ($LASTEXITCODE -ne 0) { throw "Could not run bundletool: $versionOutput" }
    Write-Host ("Using bundletool {0}" -f ($versionOutput -join ' ')) -ForegroundColor DarkGray

    $workPath = Join-Path ([IO.Path]::GetTempPath()) ('huzzle-apk-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $workPath | Out-Null
    $apksPath = Join-Path $workPath 'generated.apks'
    $stagedApkPath = Join-Path $workPath 'universal.apk'
    $storePasswordPath = Join-Path $workPath 'keystore-password.txt'
    $keyPasswordPath = Join-Path $workPath 'key-password.txt'
    Write-SecretFile $storePassword $storePasswordPath

    $arguments = @(
        '-jar', $bundletoolPath,
        'build-apks',
        "--bundle=$($bundle.FullName)",
        "--output=$apksPath",
        '--mode=universal',
        '--overwrite',
        "--ks=$keystorePath",
        "--ks-key-alias=$keyAlias",
        "--ks-pass=file:$storePasswordPath"
    )
    if ($keyPassword.Length -gt 0) {
        Write-SecretFile $keyPassword $keyPasswordPath
        $arguments += "--key-pass=file:$keyPasswordPath"
    }

    Write-Host "Building a universal APK from $($bundle.Name)..." -ForegroundColor Cyan
    & $javaPath @arguments
    if ($LASTEXITCODE -ne 0) { throw "bundletool failed with exit code $LASTEXITCODE." }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [System.IO.Compression.ZipFile]::OpenRead($apksPath)
    try {
        $entry = $archive.Entries | Where-Object { $_.FullName -match '(^|/)universal\.apk$' } | Select-Object -First 1
        if (-not $entry) { throw 'bundletool finished but did not include universal.apk in its output.' }
        $entryStream = $entry.Open()
        $apkStream = [IO.File]::Create($stagedApkPath)
        try {
            $entryStream.CopyTo($apkStream)
        } finally {
            $apkStream.Dispose()
            $entryStream.Dispose()
        }
    } finally {
        $archive.Dispose()
    }

    if (-not (Test-Path -LiteralPath $stagedApkPath -PathType Leaf) -or
        (Get-Item -LiteralPath $stagedApkPath).Length -eq 0) {
        throw 'The generated universal APK is missing or empty.'
    }

    Move-Item -LiteralPath $stagedApkPath -Destination $apkPath -Force
    Write-Host "`nSuccess. APK created beside the bundle:`n$apkPath" -ForegroundColor Green
} catch {
    Write-Host "`nAPK creation failed: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    if ($storePassword) { $storePassword.Dispose() }
    if ($keyPassword) { $keyPassword.Dispose() }
    if ($workPath -and (Test-Path -LiteralPath $workPath -PathType Container)) {
        Remove-Item -LiteralPath $workPath -Recurse -Force -ErrorAction SilentlyContinue
    }
}
