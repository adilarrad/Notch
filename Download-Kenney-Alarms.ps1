$ErrorActionPreference = 'Stop'
$dest = Join-Path $PSScriptRoot 'src/features/todos/alarm-audio'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$base = 'https://raw.githubusercontent.com/Calinou/kenney-interface-sounds/4596a49eaf5a533948d49a47467f606bcdea70ff/addons/kenney_interface_sounds'
$files = @{ 'bong_001.wav'='523b70e58ce146b7c7dbf08596c1d80d2ec95790'; 'confirmation_001.wav'='57b0731148815280947db27a3015c483c3fa24e7'; 'error_008.wav'='d8b6354f86484ff904a9184acdc35aa074c07409' }
foreach ($name in $files.Keys) {
    $target = Join-Path $dest $name
    $temp = "$target.download"
    try {
        Invoke-WebRequest -Uri "$base/$name" -OutFile $temp
        $bytes = [IO.File]::ReadAllBytes($temp)
        $header = [Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)" + [char]0)
        $sha = [Security.Cryptography.SHA1]::Create()
        try { $hash = ([BitConverter]::ToString($sha.ComputeHash([byte[]]($header + $bytes)))).Replace('-','').ToLowerInvariant() } finally {$sha.Dispose()}
        if ($hash -ne $files[$name]) { throw "Git blob integrity check failed: $name" }
        Move-Item -Force $temp $target
        Write-Host "Verified: $name"
    } finally { if (Test-Path $temp) { Remove-Item $temp -Force } }
}
Write-Host 'Upload all three WAV files into src/features/todos/alarm-audio/.'
