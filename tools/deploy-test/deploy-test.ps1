[CmdletBinding()]
param([string]$PackagePath, [switch]$ValidateOnly)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# This is intentionally fixed to the existing TEST directory only.
$RemoteRoot = $null
$Server = $null
$User = $null
$LocalState = Join-Path $env:LOCALAPPDATA 'CafeFlore-Test'
$TempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('FloreTest-' + [Guid]::NewGuid().ToString('N'))
$session = $null
$secret = $null
$backup = $null
$script:writeStarted = $false

function Select-Package {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    try {
        $dialog.Title = 'Wybierz paczke aktualizacji z GitHub Actions'
        $dialog.Filter = 'Paczka ZIP (*.zip)|*.zip'
        $dialog.CheckFileExists = $true
        $dialog.Multiselect = $false
        if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { throw 'Nie wybrano paczki.' }
        return $dialog.FileName
    } finally { $dialog.Dispose() }
}

function Assert-Component([string]$Name) {
    if ($Name -cnotmatch '^[A-Za-z0-9._-]+$' -or $Name -in @('.', '..') -or $Name.EndsWith('.')) { throw "Niedozwolona nazwa: $Name" }
    if ($Name -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)') { throw "Niedozwolona nazwa systemowa: $Name" }
}

function Assert-AllowedPath([string]$Relative) {
    foreach ($part in $Relative.Split('/')) { Assert-Component $part }
    $explicit = @('public/index.html','public/favicon.svg','public/.htaccess','public/api/.htaccess','public/api/index.php')
    if ($Relative -cin $explicit) { return }
    if ($Relative -cmatch '^public/assets/[A-Za-z0-9_-][A-Za-z0-9._-]*\.(js|mjs|css|map|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|otf|wasm|json|avif|webmanifest)$') { return }
    if ($Relative -cmatch '^private/src/[A-Za-z0-9_-][A-Za-z0-9._-]*\.php$' -and [IO.Path]::GetFileName($Relative) -notin @('config.php','setup.php','migration.php','install-key.php')) { return }
    throw "Plik poza lista dozwolonych: $Relative"
}

function Copy-ZipEntry($Entry, [string]$Destination) {
    $parent = Split-Path -Parent $Destination
    [void][IO.Directory]::CreateDirectory($parent)
    $inputStream = $Entry.Open()
    try {
        $outputStream = [IO.File]::Open($Destination,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
    } finally { $inputStream.Dispose() }
}

function Read-UpdatePackage([string]$Path) {
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $path = (Resolve-Path -LiteralPath $Path).Path
    if ((Get-Item -LiteralPath $path).Length -gt 100MB) { throw 'Paczka zbyt duza.' }
    [void][IO.Directory]::CreateDirectory($TempRoot)
    $zip = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        # GitHub's artifact is an outer zip; users may also select its inner zip.
        if ($zip.Entries.Count -eq 1 -and $zip.Entries[0].FullName -ceq 'flore-test-update.zip') {
            $outerEntry = $zip.Entries[0]
            if ($outerEntry.Length -gt 100MB) { throw 'Paczka wewnetrzna zbyt duza.' }
            $inner = Join-Path $TempRoot 'inner.zip'
            Copy-ZipEntry $outerEntry $inner
            $zip.Dispose()
            $zip = [IO.Compression.ZipFile]::OpenRead($inner)
        }
        if ($zip.Entries.Count -gt 500 -or $zip.Entries.Count -lt 5) { throw 'Nieprawidlowa liczba plikow w paczce.' }
        [long]$total = 0
        $seen = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
        $files = [System.Collections.Generic.List[object]]::new()
        $commit = $null
        foreach ($entry in $zip.Entries) {
            $name = $entry.FullName
            $total += $entry.Length
            if ($total -gt 100MB -or $entry.Length -gt 50MB) { throw 'Rozpakowana paczka zbyt duza.' }
            if (-not $seen.Add($name)) { throw "Powtorzona nazwa: $name" }
            if ((($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000) { throw 'Paczka zawiera dowiazanie symboliczne.' }
            if ($name -ceq 'PRZECZYTAJ.txt') {
                if ($entry.Length -gt 8192) { throw 'Nieprawidlowy opis paczki.' }
                $reader = [IO.StreamReader]::new($entry.Open())
                try { $manifest = $reader.ReadToEnd() } finally { $reader.Dispose() }
                if ($manifest -notmatch '(?m)^Commit: ([a-f0-9]{40})\s*$') { throw 'Brak identyfikatora wersji GitHub.' }
                $commit = $matches[1]
                continue
            }
            if (-not $name.StartsWith('cafe-flore-test/',[StringComparison]::Ordinal)) { throw "Plik poza katalogiem testowym: $name" }
            $relative = $name.Substring('cafe-flore-test/'.Length)
            Assert-AllowedPath $relative
            $local = Join-Path (Join-Path $TempRoot 'payload') ($relative.Replace('/',[IO.Path]::DirectorySeparatorChar))
            Copy-ZipEntry $entry $local
            if ((Get-Item -LiteralPath $local).Length -ne $entry.Length) { throw "Niepelny plik: $relative" }
            $order = if ($relative -eq 'public/index.html') { 4 } elseif ($relative.StartsWith('public/assets/')) { 0 } elseif ($relative.StartsWith('private/src/')) { 1 } elseif ($relative.StartsWith('public/api/')) { 2 } else { 3 }
            $files.Add([pscustomobject]@{ Relative=$relative; Local=$local; Order=$order })
        }
        if (-not $commit) { throw 'Brak opisu paczki.' }
        foreach ($required in @('public/index.html','public/api/index.php','private/src/App.php','public/.htaccess','public/api/.htaccess')) {
            if (-not ($files.Relative -ccontains $required)) { throw "Brak wymaganego pliku: $required" }
        }
        if (-not ($files.Relative -clike 'public/assets/*')) { throw 'Paczka nie zawiera zbudowanego interfejsu.' }
        return [pscustomobject]@{ Commit=$commit; Files=@($files | Sort-Object Order,Relative) }
    } finally { $zip.Dispose() }
}

function Get-WinSCPAssembly {
    $paths = @()
    if (${env:ProgramFiles(x86)}) { $paths += (Join-Path ${env:ProgramFiles(x86)} 'WinSCP\WinSCPnet.dll') }
    if ($env:ProgramFiles) { $paths += (Join-Path $env:ProgramFiles 'WinSCP\WinSCPnet.dll') }
    if ($env:LOCALAPPDATA) { $paths += (Join-Path $env:LOCALAPPDATA 'Programs\WinSCP\WinSCPnet.dll') }
    foreach ($p in $paths) { if (Test-Path -LiteralPath $p -PathType Leaf) { return $p } }
    throw 'Nie znaleziono WinSCPnet.dll. Zainstaluj WinSCP z oficjalnej strony (pelna instalacja).'
}

function Get-RemoteChild([string]$Parent,[string]$Name) {
    $candidate = @($session.ListDirectory($Parent).Files | Where-Object { $_.Name -ceq $Name })
    if ($candidate.Count -gt 1) { throw "Niejednoznaczna sciezka: $Parent/$Name" }
    if ($candidate.Count -eq 1) { return $candidate[0] }
    return $null
}

function Assert-RemoteDirectory([string]$Parent,[string]$Name) {
    $dir = Get-RemoteChild $Parent $Name
    if ($null -eq $dir -or $dir.FileType -ne 'D') { throw "Brak zwyklego katalogu: $Parent/$Name (lub dowiazanie symboliczne)." }
}

try {
    if (-not $PackagePath) { $PackagePath = Select-Package }
    $package = Read-UpdatePackage $PackagePath
    Write-Host ('Paczka poprawna, commit: ' + $package.Commit)
    Write-Host ('Plikow do aktualizacji: ' + $package.Files.Count)
    if ($ValidateOnly) { Write-Host 'OK: tylko kontrola paczki, bez laczenia z serwerem.'; exit 0 }
    if (-not $env:LOCALAPPDATA) { throw 'Brak lokalnego katalogu ustawien Windows.' }
    $dll = Get-WinSCPAssembly
    Add-Type -Path $dll
    [void][IO.Directory]::CreateDirectory($LocalState)
    $connectionFile = Join-Path $LocalState 'connection.json'
    if (Test-Path -LiteralPath $connectionFile -PathType Leaf) {
        $connection = Get-Content -LiteralPath $connectionFile -Raw | ConvertFrom-Json
        $Server = [string]$connection.server
        $User = [string]$connection.username
        $fingerprint = [string]$connection.fingerprint
    } else {
        Write-Host 'Pierwsze uruchomienie. Podaj parametry SFTP z OVH (bez hasla).'
        $Server = (Read-Host 'Serwer SFTP (ftp.clusterXXX.hosting.ovh.net)').Trim()
        $User = (Read-Host 'Login SFTP').Trim()
        Write-Host 'Wklej zweryfikowany odcisk SHA-256 klucza serwera SFTP.'
        Write-Host 'Odcisk znajdziesz w WinSCP: Tabs > Server/protocol Information. Porownaj z zaufanym FileZilla/OVH.'
        $fingerprint = (Read-Host 'Odcisk klucza (pelny zapis WinSCP)').Trim()
    }
    if ($Server -cnotmatch '^ftp\.cluster[0-9]+\.hosting\.ovh\.net$' -or $User -cnotmatch '^[A-Za-z0-9_-]{1,32}$') { throw 'Nieprawidlowe parametry SFTP. Nie lacze sie z serwerem.' }
    if ($fingerprint -notmatch '^(ssh-(rsa|ed25519)|ecdsa-sha2-nistp(256|384|521)) [0-9]+ (SHA256:)?[A-Za-z0-9+/]{43}=?$') { throw 'Nieprawidlowy odcisk SHA-256. Nie lacze sie z serwerem.' }
    $RemoteRoot = "/home/$User/cafe-flore-test"
    foreach ($file in $package.Files) { $file | Add-Member -NotePropertyName Remote -NotePropertyValue "$RemoteRoot/$($file.Relative)" }
    Write-Host 'Cel aktualizacji: https://test.flore.brdabikes.pl/'
    Write-Host $RemoteRoot
    if ((Read-Host 'Aby potwierdzic aktualizacje TEST, wpisz TEST') -cne 'TEST') { throw 'Anulowano.' }
    $secret = Read-Host 'Haslo SFTP (nie jest zapisywane)' -AsSecureString
    if ($secret.Length -eq 0) { throw 'Nie podano hasla.' }
    $options = New-Object WinSCP.SessionOptions -Property @{
        Protocol=[WinSCP.Protocol]::Sftp; HostName=$Server; PortNumber=22; UserName=$User
        SecurePassword=$secret; SshHostKeyFingerprint=$fingerprint
    }
    $session = New-Object WinSCP.Session
    $session.ExecutablePath = Join-Path (Split-Path -Parent $dll) 'WinSCP.exe'
    $session.Open($options)
    if (-not (Test-Path -LiteralPath $connectionFile)) { @{server=$Server; username=$User; fingerprint=$fingerprint} | ConvertTo-Json | Set-Content -LiteralPath $connectionFile -Encoding ASCII }
    # Check every fixed parent from the already observed home path. Refuse non-regular objects.
    Assert-RemoteDirectory "/home/$User" 'cafe-flore-test'
    Assert-RemoteDirectory $RemoteRoot 'public'
    Assert-RemoteDirectory $RemoteRoot 'private'
    Assert-RemoteDirectory "$RemoteRoot/public" 'api'
    Assert-RemoteDirectory "$RemoteRoot/public" 'assets'
    Assert-RemoteDirectory "$RemoteRoot/private" 'src'
    foreach ($required in @('public/index.html','public/api/index.php','private/src/App.php','private/config.php')) {
        $split = $required.LastIndexOf('/')
        $item = Get-RemoteChild "$RemoteRoot/$($required.Substring(0,$split))" ($required.Substring($split+1))
        if ($null -eq $item -or $item.FileType -ne '-') { throw "Brak oczekiwanego pliku w istniejacej instalacji: $required" }
    }
    $backup = Join-Path (Join-Path $LocalState 'backup') ((Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
    [void][IO.Directory]::CreateDirectory($backup)
    $transfers = New-Object WinSCP.TransferOptions
    $transfers.TransferMode = [WinSCP.TransferMode]::Binary
    $transfers.PreserveTimestamp = $false
    # Preflight and back up ONLY code files that will be overwritten; never read config.php.
    foreach ($file in $package.Files) {
        $split = $file.Remote.LastIndexOf('/')
        $old = Get-RemoteChild ($file.Remote.Substring(0,$split)) ($file.Remote.Substring($split+1))
        if ($null -ne $old) {
            if ($old.FileType -ne '-') { throw "Niedozwolony typ zdalnego pliku: $($file.Relative)" }
            $dest = Join-Path $backup ($file.Relative.Replace('/',[IO.Path]::DirectorySeparatorChar))
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dest))
            $session.GetFiles($file.Remote,$dest,$false,$transfers).Check()
            if (-not (Test-Path -LiteralPath $dest -PathType Leaf) -or (Get-Item -LiteralPath $dest).Length -ne $old.Length) { throw "Nie udalo sie wykonac kopii: $($file.Relative)" }
        }
    }
    Set-Content -LiteralPath (Join-Path $backup 'VERSION.txt') -Value ("Paczka docelowa: " + $package.Commit) -Encoding ASCII
    Write-Host "Kopia nadpisywanych plikow: $backup"
    $transfers.ResumeSupport.State = [WinSCP.TransferResumeSupportState]::On
    foreach ($file in $package.Files) {
        $script:writeStarted = $true
        Write-Host "Wysylam: $($file.Relative)"
        $session.PutFiles($file.Local,$file.Remote,$false,$transfers).Check()
        $check = Join-Path (Join-Path $TempRoot 'verify') ($file.Relative.Replace('/',[IO.Path]::DirectorySeparatorChar))
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $check))
        $session.GetFiles($file.Remote,$check,$false,$transfers).Check()
        if ((Get-FileHash -LiteralPath $file.Local -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath $check -Algorithm SHA256).Hash) { throw "Niezgodna suma pliku po przeslaniu: $($file.Relative)" }
    }
    Write-Host 'GOTOWE. Wszystkie pliki zostaly zweryfikowane. Baza, konfiguracja i produkcja nie byly aktualizowane.' -ForegroundColor Green
    try { Start-Process 'https://test.flore.brdabikes.pl/' } catch { Write-Host 'Otworz recznie: https://test.flore.brdabikes.pl/' }
    exit 0
} catch {
    Write-Host ('STOP: ' + $_.Exception.Message) -ForegroundColor Red
    if ($script:writeStarted) { Write-Host 'Aktualizacja mogla byc czesciowa. Nie wdrazaj produkcji. Skontaktuj sie z osoba prowadzaca projekt.'; Write-Host "Kopia plikow testowych: $backup" }
    else { Write-Host 'Nie rozpoczelismy wysylania plikow.' }
    exit 1
} finally {
    if ($null -ne $session) { $session.Dispose() }
    if ($null -ne $secret) { $secret.Dispose() }
    if (Test-Path -LiteralPath $TempRoot) { Remove-Item -LiteralPath $TempRoot -Recurse -Force }
}
