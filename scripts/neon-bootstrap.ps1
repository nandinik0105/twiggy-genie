#requires -Version 5.1
$ErrorActionPreference = 'Stop'
$secret = Read-Host 'Paste the DIRECT Neon connection string for the new twiggy_genie database' -AsSecureString
$previousUrl = $env:DATABASE_URL
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $connection = [Net.NetworkCredential]::new('', $secret).Password
    $target = $null
    if (-not [Uri]::TryCreate($connection, [UriKind]::Absolute, [ref] $target) -or
        $target.Scheme -notin @('postgres', 'postgresql') -or
        -not $target.Host.EndsWith('.neon.tech') -or
        $target.Host -match '-pooler\.' -or
        $target.AbsolutePath -cne '/twiggy_genie' -or
        $target.Query -notmatch '(?:[?&])sslmode=(?:require|verify-full)(?:&|$)') {
        throw 'Use the direct TLS connection from the dedicated Neon twiggy_genie database.'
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
} finally {
    $env:DATABASE_URL = $previousUrl
    $secret.Dispose()
    Pop-Location
}
