param(
    [string]$Go = 'go',
    [string]$OutputDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'release')
)
$ErrorActionPreference = 'Stop'
$sourceDirectory = $PSScriptRoot
$oldCgo = $env:CGO_ENABLED
$oldGoos = $env:GOOS
$oldGoarch = $env:GOARCH
$version = '1.5.0'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
Push-Location -LiteralPath $sourceDirectory
try {
    $env:CGO_ENABLED = '0'
    $env:GOOS = ''
    $env:GOARCH = ''
    & $Go test ./...
    if ($LASTEXITCODE -ne 0) { throw 'EasyChooser Go tests failed.' }
    foreach ($target in @(
        @{ OS = 'linux'; Arch = 'amd64'; Name = "easychooser-web-v$version-linux-amd64" },
        @{ OS = 'windows'; Arch = 'amd64'; Name = "easychooser-web-v$version-windows-amd64.exe" }
    )) {
        $env:GOOS = $target.OS
        $env:GOARCH = $target.Arch
        $destination = Join-Path $OutputDirectory $target.Name
        & $Go build -buildvcs=false -trimpath -ldflags '-s -w' -o $destination .
        if ($LASTEXITCODE -ne 0) { throw ('Go build failed: ' + $target.OS) }
        Get-Item -LiteralPath $destination | Select-Object FullName, Length, LastWriteTime
    }
}
finally {
    $env:CGO_ENABLED = $oldCgo
    $env:GOOS = $oldGoos
    $env:GOARCH = $oldGoarch
    Pop-Location
}
