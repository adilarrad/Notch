# Translated from BrimDeck (Apache-2.0, github.com/MoFeng2223/BrimDeck), scripts/PortablePackage.ps1.
# Builds the portable zip from the release executables: one folder with Crest.exe, crest-notify.exe, the Crest.portable marker
# (with it the app keeps its data in a data folder next to the exe and updates itself in place, see
# src-tauri/src/portable.rs) and a short note about the WebView2 runtime.
#   pwsh scripts/portable-package.ps1 -Exe src-tauri/target/release/crest.exe -Destination Crest-0.3.0-Portable-x64.zip
# crest-notify.exe is taken from the same folder as -Exe unless -Notify names it.
param(
    [Parameter(Mandatory)][string]$Exe,
    [Parameter(Mandatory)][string]$Destination,
    [string]$Notify = (Join-Path (Split-Path -Parent $Exe) 'crest-notify.exe'),
    [string]$Folder = 'Notch'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$marker = "Portable copy of Notch. Data is stored beside the executable when the folder is writable.`r`n"
$readme = @"
Notch portable

Notch is a customized fork of Crest.
Original project: https://github.com/andrealo20/crest

Extract the entire folder before running Crest.exe.
No installation is required.

Settings and application data stay in the data folder
when the portable directory is writable.

API keys are stored separately in Windows Credential Manager.
The vault remains protected by Windows DPAPI.

Updates are managed manually through the Notch repository:
https://github.com/adilarrad/Notch

Do not install original Crest updates over Notch.

For initial testing, quit Crest before launching Notch.
Simultaneous operation has not yet been validated.

Notch requires Microsoft Edge WebView2 Runtime:
https://developer.microsoft.com/microsoft-edge/webview2/
"@

if (Test-Path -LiteralPath $Destination) { Remove-Item -LiteralPath $Destination }
$zip = [IO.Compression.ZipFile]::Open([IO.Path]::GetFullPath($Destination), [IO.Compression.ZipArchiveMode]::Create)
try {
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Resolve-Path -LiteralPath $Exe).Path, "$Folder/Crest.exe", [IO.Compression.CompressionLevel]::Optimal)
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Resolve-Path -LiteralPath $Notify).Path, "$Folder/crest-notify.exe", [IO.Compression.CompressionLevel]::Optimal)
    # The licence texts the GPL and the bundled fonts and libraries ask to travel with a copy.
    $root = Split-Path -Parent $PSScriptRoot
    foreach ($file in @(Get-Item -LiteralPath (Join-Path $root 'LICENSE')) + @(Get-ChildItem -LiteralPath (Join-Path $root 'licenses') -File)) {
        $name = if ($file.Name -eq 'LICENSE') { 'LICENSE' } else { "licenses/$($file.Name)" }
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, "$Folder/$name", [IO.Compression.CompressionLevel]::Optimal)
    }
    foreach ($entry in @(@{ Name = 'Notch.portable'; Text = $marker }, @{ Name = 'README-portable.txt'; Text = $readme -replace "`r?`n", "`r`n" })) {
        $writer = [IO.StreamWriter]::new($zip.CreateEntry("$Folder/$($entry.Name)").Open(), [Text.UTF8Encoding]::new($false))
        try { $writer.Write($entry.Text) } finally { $writer.Dispose() }
    }
}
finally { $zip.Dispose() }
Get-Item -LiteralPath $Destination
