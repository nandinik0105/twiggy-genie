#requires -Version 5.1
[CmdletBinding()]
param([switch] $FromClipboard, [switch] $VerifyIdempotency)

$ErrorActionPreference = 'Stop'
if ($FromClipboard) {
    $clipboard = Get-Clipboard -Raw
    if ([string]::IsNullOrWhiteSpace($clipboard)) { throw 'Copy the direct URL from Neon Connect first.' }
    $secret = ConvertTo-SecureString -String $clipboard -AsPlainText -Force
    $clipboard = $null
} else {
    $secret = Read-Host 'Paste the DIRECT Neon connection string for the twiggy_genie database' -AsSecureString
}
$previousUrl = $env:DATABASE_URL
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $connection = [Net.NetworkCredential]::new('', $secret).Password.Trim()
    if ($connection -cmatch "^psql\s+'([^']+)'$") {
        $connection = $Matches[1]
    }
    $target = $null
    if (-not [Uri]::TryCreate($connection, [UriKind]::Absolute, [ref] $target) -or
        $target.Scheme -notin @('postgres', 'postgresql') -or $target.Fragment) {
        throw 'Paste the PostgreSQL URL from Neon Connect.'
    }
    if (-not $target.Host.EndsWith('.neon.tech', [StringComparison]::OrdinalIgnoreCase) -or $target.Host -match '-pooler\.') {
        throw 'Choose the Neon endpoint with Connection pooling turned off.'
    }
    if ($target.AbsolutePath -cne '/twiggy_genie') {
        throw 'Select the twiggy_genie database in Neon Connect before copying the URL.'
    }
    $tlsModes = @(foreach ($parameter in $target.Query.TrimStart('?').Split('&')) {
        $name, $value = $parameter -split '=', 2
        if ([Uri]::UnescapeDataString($name) -ieq 'sslmode') {
            [Uri]::UnescapeDataString([string] $value)
        }
    })
    if ($tlsModes.Count -ne 1 -or $tlsModes[0] -cnotin @('require', 'verify-full')) {
        throw 'The direct Neon URL must contain exactly one sslmode setting of require or verify-full.'
    }
    if ($FromClipboard -and ([string] (Get-Clipboard -Raw)).Trim() -ceq ([Net.NetworkCredential]::new('', $secret).Password.Trim())) {
        Set-Clipboard -Value ' '
    }
    foreach ($file in @('restaurants.json', 'dishes.json', 'intents.json')) {
        if (-not (Test-Path -LiteralPath (Join-Path 'data/twiggy_genie_v1' $file) -PathType Leaf)) {
            throw 'Extract the official Twiggy Genie competition ZIP into data first.'
        }
    }
    $env:DATABASE_URL = $connection
    foreach ($task in @('db:generate', 'db:migrate', 'db:seed')) {
        npm.cmd run $task
        if ($LASTEXITCODE -ne 0) { throw "$task failed. Check Neon connectivity and the selected database role." }
    }
    $first = npm.cmd run --silent db:verify-catalogue
    if ($LASTEXITCODE -ne 0) { throw 'The catalogue verification failed.' }
    $first
    if ($VerifyIdempotency) {
        npm.cmd run db:seed
        if ($LASTEXITCODE -ne 0) { throw 'The repeat seed failed.' }
        $second = npm.cmd run --silent db:verify-catalogue
        if ($LASTEXITCODE -ne 0 -or ($first -join "`n") -cne ($second -join "`n")) {
            throw 'The catalogue changed on the second seed.'
        }
        Write-Output 'Catalogue counts, relationships, availability, and content remained identical after the second seed.'
    }
} finally {
    $env:DATABASE_URL = $previousUrl
    $secret.Dispose()
    Pop-Location
}
