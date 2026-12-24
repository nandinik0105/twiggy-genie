#requires -Version 5.1
[CmdletBinding(DefaultParameterSetName = 'Start')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Secure')]
    [switch] $SecureExistingCluster,

    [Parameter(Mandatory, ParameterSetName = 'Migrate')]
    [switch] $Migrate
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$directory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'TwiggyGenie'
$appSecret = Join-Path $directory 'postgres-url.dpapi'
$adminSecret = Join-Path $directory 'postgres-admin-url.dpapi'
$port = 55439

function Read-DatabaseUrl([string] $Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw 'The PostgreSQL credential is missing. Secure the local cluster first.'
    }
    $secure = ConvertTo-SecureString ([IO.File]::ReadAllText($Path))
    try { [Net.NetworkCredential]::new('', $secure).Password }
    finally { $secure.Dispose() }
}

function Initialize-DatabaseUrl([string] $Path, [string] $Role) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $password = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $url = "postgresql://${Role}:${password}@127.0.0.1:$port/postgres"
        $secure = ConvertTo-SecureString $url -AsPlainText -Force
        try { [IO.File]::WriteAllText($Path, (ConvertFrom-SecureString -SecureString $secure)) }
        finally { $secure.Dispose() }
    }
    $url = Read-DatabaseUrl $Path
    $pattern = '^postgresql://' + [regex]::Escape($Role) + ':(?<password>[a-f0-9]{64})@127\.0\.0\.1:' + $port + '/postgres$'
    $match = [regex]::Match($url, $pattern)
    if (-not $match.Success) { throw 'The saved credential does not match this local PostgreSQL cluster.' }
    $match.Groups['password'].Value
}

if ($Migrate) {
    $previousUrl = $env:DATABASE_URL
    Push-Location $root
    try {
        $env:DATABASE_URL = Read-DatabaseUrl $adminSecret
        npm.cmd run db:migrate
        $exitCode = $LASTEXITCODE
    } finally {
        $env:DATABASE_URL = $previousUrl
        Pop-Location
    }
    exit $exitCode
}

$cluster = Join-Path $root '.local/pgdata'
$bin = Join-Path $root '.local/node_modules/@embedded-postgres/windows-x64/native/bin'
$postgres = Join-Path $bin 'postgres.exe'
$control = Join-Path $bin 'pg_ctl.exe'
$hba = Join-Path $cluster 'pg_hba.conf'
$rules = @'
# Twiggy Genie local PostgreSQL
host    postgres    twiggy_app    127.0.0.1/32    scram-sha-256
host    postgres    postgres      127.0.0.1/32    scram-sha-256
'@ -replace '\r?\n', "`n"

if (-not (Test-Path -LiteralPath $hba -PathType Leaf) -or -not (Test-Path -LiteralPath $postgres -PathType Leaf)) {
    throw 'The existing workspace-local PostgreSQL cluster or binary could not be found.'
}

if ($SecureExistingCluster) {
    & $control status -D $cluster | Out-Null
    if ($LASTEXITCODE -ne 3) { throw 'Stop the workspace-local PostgreSQL process before changing its authentication.' }

    [void] [IO.Directory]::CreateDirectory($directory)
    $adminPassword = Initialize-DatabaseUrl $adminSecret 'postgres'
    $appPassword = Initialize-DatabaseUrl $appSecret 'twiggy_app'
    $sql = @'
BEGIN;
SET LOCAL password_encryption = 'scram-sha-256';
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'twiggy_app') THEN CREATE ROLE twiggy_app; END IF; END $$;
ALTER ROLE postgres PASSWORD '__ADMIN_PASSWORD__';
ALTER ROLE twiggy_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '__APP_PASSWORD__';
GRANT CONNECT ON DATABASE postgres TO twiggy_app;
GRANT USAGE ON SCHEMA public TO twiggy_app;
DO $$ DECLARE item record; BEGIN FOR item IN SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' LOOP EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO twiggy_app', item.tablename); END LOOP; END $$;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO twiggy_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO twiggy_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO twiggy_app;
COMMIT;
'@
    $statement = $sql.Replace('__ADMIN_PASSWORD__', $adminPassword).Replace('__APP_PASSWORD__', $appPassword)
    try {
        $ErrorActionPreference = 'Continue'
        $output = $statement | & $postgres --single -D $cluster -c log_statement=none -c log_min_error_statement=panic postgres 2>&1
        if ($LASTEXITCODE -ne 0 -or ($output -match '(ERROR|FATAL|PANIC):')) {
            throw 'PostgreSQL rejected the offline setup. Credential-bearing SQL output was withheld.'
        }
    } finally {
        $ErrorActionPreference = 'Stop'
        $statement = $null
        $output = $null
        $adminPassword = $null
        $appPassword = $null
    }
    [IO.File]::WriteAllText($hba, $rules + "`n")
    Write-Output 'Loopback-only PostgreSQL SCRAM and separate runtime credentials are configured.'
    return
}

if (([IO.File]::ReadAllText($hba) -replace '\r?\n', "`n").Trim() -ne $rules.Trim()) {
    throw 'The local PostgreSQL authentication rules do not match. Secure the cluster before starting it.'
}
& $postgres -D $cluster -p $port -h 127.0.0.1
exit $LASTEXITCODE
