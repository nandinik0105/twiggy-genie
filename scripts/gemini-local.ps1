#requires -Version 5.1
[CmdletBinding(DefaultParameterSetName = 'Start')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Store')]
    [switch] $StoreKey,

    [Parameter(ParameterSetName = 'Store')]
    [switch] $FromClipboard,

    [Parameter(Mandatory, ParameterSetName = 'Check')]
    [switch] $CheckKey,

    [Parameter(Mandatory, ParameterSetName = 'Evaluate')]
    [switch] $Evaluate,

    [Parameter(ParameterSetName = 'Start')]
    [Parameter(ParameterSetName = 'Evaluate')]
    [ValidatePattern('^gemini-[a-zA-Z0-9.-]+$')]
    [string] $Model = 'gemini-3.5-flash-lite'
)

$ErrorActionPreference = 'Stop'
$directory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'TwiggyGenie'
$keyFile = Join-Path $directory 'gemini-key.dpapi'
$databaseFile = Join-Path $directory 'postgres-url.dpapi'

function Assert-GeminiKeyFormat([Security.SecureString] $Credential) {
    $value = [Net.NetworkCredential]::new('', $Credential).Password.Trim()
    if ($value -cnotmatch '^[A-Za-z0-9._-]{30,200}$') {
        throw 'Expected the raw Gemini API key. Copy it with the key copy button in Google AI Studio. No changes were saved.'
    }
}

if ($StoreKey) {
    if ($FromClipboard) {
        $clipboard = Get-Clipboard -Raw
        if ([string]::IsNullOrWhiteSpace($clipboard)) { throw 'The clipboard is empty.' }
        $key = ConvertTo-SecureString -String $clipboard.Trim() -AsPlainText -Force
        $clipboard = $null
    } else {
        $key = Read-Host 'Enter your replacement Google AI Studio API key' -AsSecureString
    }
    try {
        Assert-GeminiKeyFormat $key
        [void] [IO.Directory]::CreateDirectory($directory)
        [IO.File]::WriteAllText($keyFile, (ConvertFrom-SecureString -SecureString $key))
        Write-Output 'Gemini key saved for this Windows account.'
    } finally {
        $key.Dispose()
    }
    return
}

if (-not $Evaluate -and -not [IO.File]::Exists($keyFile)) {
    throw 'No Gemini key is saved. Run this script with -StoreKey first.'
}

if ($CheckKey) {
    $key = ConvertTo-SecureString ([IO.File]::ReadAllText($keyFile))
    try { Assert-GeminiKeyFormat $key } finally { $key.Dispose() }
    Write-Output 'Gemini key format is valid.'
    return
}

$previousKey = $env:LLM_API_KEY
$previousModel = $env:LLM_MODEL
$previousProvider = $env:LLM_PROVIDER
$previousDatabaseUrl = $env:DATABASE_URL
$previousInterval = $env:GEMINI_REQUEST_INTERVAL_MS
$exitCode = 1
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $env:LLM_PROVIDER = 'gemini'
    $env:LLM_MODEL = $Model
    if ($Evaluate) {
        npm.cmd run eval
    } else {
        $key = ConvertTo-SecureString ([IO.File]::ReadAllText($keyFile))
        try {
            Assert-GeminiKeyFormat $key
            $env:LLM_API_KEY = [Net.NetworkCredential]::new('', $key).Password.Trim()
        } finally {
            $key.Dispose()
        }
        if (-not $env:DATABASE_URL -and (Test-Path -LiteralPath $databaseFile -PathType Leaf)) {
            $database = ConvertTo-SecureString ([IO.File]::ReadAllText($databaseFile))
            try { $env:DATABASE_URL = [Net.NetworkCredential]::new('', $database).Password }
            finally { $database.Dispose() }
        }
        if (-not $env:GEMINI_REQUEST_INTERVAL_MS) { $env:GEMINI_REQUEST_INTERVAL_MS = '4250' }
        npm.cmd start
    }
    $exitCode = $LASTEXITCODE
} finally {
    $env:LLM_API_KEY = $previousKey
    $env:LLM_MODEL = $previousModel
    $env:LLM_PROVIDER = $previousProvider
    $env:DATABASE_URL = $previousDatabaseUrl
    $env:GEMINI_REQUEST_INTERVAL_MS = $previousInterval
    Pop-Location
}
exit $exitCode
