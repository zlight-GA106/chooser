param(
    [string]$Go = 'go'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = '1.6.3'
$releaseDirectory = Join-Path $root 'release'
& (Join-Path $PSScriptRoot 'build-go.ps1') -Go $Go -OutputDirectory $releaseDirectory
if ($LASTEXITCODE -ne 0) { throw 'Go build failed; release archives were not created.' }

$linuxName = "easychooser-web-v$version-linux-amd64"
$windowsName = "easychooser-web-v$version-windows-amd64.exe"
$serverZip = "easychooser-server-v$version.zip"
$webZip = "easychooser-web-v$version.zip"
$checksumName = "SHA256-WEB-v$version.txt"
$linuxPath = Join-Path $releaseDirectory $linuxName
$windowsPath = Join-Path $releaseDirectory $windowsName
foreach ($path in @($linuxPath, $windowsPath)) {
    if (-not (Test-Path -LiteralPath $path)) { throw "Missing build output: $path" }
}

$staging = Join-Path $releaseDirectory '.staging'
if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
New-Item -ItemType Directory -Force -Path $staging | Out-Null
try {
    Copy-Item -LiteralPath $linuxPath -Destination (Join-Path $staging $linuxName)
    Copy-Item -LiteralPath $windowsPath -Destination (Join-Path $staging $windowsName)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'LICENSE-Go.txt') -Destination (Join-Path $staging 'LICENSE-Go.txt')
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README-server.md') -Destination (Join-Path $staging 'README-server.md')
    $serverZipPath = Join-Path $releaseDirectory $serverZip
    if (Test-Path -LiteralPath $serverZipPath) { Remove-Item -LiteralPath $serverZipPath -Force }
    Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $serverZipPath -CompressionLevel Optimal

    $webZipPath = Join-Path $releaseDirectory $webZip
    if (Test-Path -LiteralPath $webZipPath) { Remove-Item -LiteralPath $webZipPath -Force }
    Compress-Archive -Path (Join-Path $PSScriptRoot 'dist\*') -DestinationPath $webZipPath -CompressionLevel Optimal
}
finally {
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
}

$artifacts = @($linuxName, $windowsName, $serverZip, $webZip)
$lines = New-Object System.Collections.Generic.List[string]
foreach ($name in $artifacts) {
    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $releaseDirectory $name)).Hash
    $lines.Add("$hash  $name")
}
$checksumText = ($lines -join "`n") + "`n"
[System.IO.File]::WriteAllText((Join-Path $releaseDirectory $checksumName), $checksumText, (New-Object System.Text.UTF8Encoding($false)))
[System.IO.File]::WriteAllText((Join-Path $root $checksumName), $checksumText, (New-Object System.Text.UTF8Encoding($false)))
Write-Output "Release artifacts written to $releaseDirectory"
Get-ChildItem -LiteralPath $releaseDirectory | Where-Object { $_.Name -in @($linuxName, $windowsName, $serverZip, $webZip, $checksumName) } | Select-Object Name, Length
Write-Output "Checksums: $checksumName"
