[CmdletBinding()]
param(
    [switch]$SkipInstall,
    [switch]$SkipCargoTest,
    [switch]$SkipReleaseBuild
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$repoRoot = $PSScriptRoot
$cargoManifest = Join-Path $repoRoot "src-tauri\Cargo.toml"
$skippedSteps = @()
if ($SkipInstall) { $skippedSteps += "npm ci" }
if ($SkipCargoTest) { $skippedSteps += "cargo test --lib" }
if ($SkipReleaseBuild) { $skippedSteps += "cargo build --release" }

function Require-Command {
    param([string]$Name)

    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required command not found: $Name"
    }
}

function Invoke-Step {
    param(
        [string]$Name,
        [scriptblock]$Action
    )

    Write-Host ""
    Write-Host "==> $Name" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "$Name failed with exit code $LASTEXITCODE."
    }
}

Require-Command "npm.cmd"
Require-Command "cargo.exe"

Push-Location $repoRoot
try {
    if (-not $SkipInstall) {
        Invoke-Step "Install frontend dependencies" {
            npm.cmd ci
        }
    }

    Invoke-Step "Build frontend" {
        npm.cmd run build
    }

    Invoke-Step "Check Rust formatting" {
        cargo.exe fmt --check --manifest-path $cargoManifest
    }

    Invoke-Step "Compile Rust test targets" {
        cargo.exe check --tests --manifest-path $cargoManifest
    }

    if (-not $SkipCargoTest) {
        Invoke-Step "Run Rust unit tests" {
            cargo.exe test --lib --manifest-path $cargoManifest
        }
    }

    if (-not $SkipReleaseBuild) {
        Invoke-Step "Build release executable" {
            cargo.exe build --release --manifest-path $cargoManifest --features custom-protocol
        }
    }

    Write-Host ""
    Write-Host "Build and selected checks completed successfully." -ForegroundColor Green
    if ($skippedSteps.Count -gt 0) {
        Write-Host ("Skipped: " + ($skippedSteps -join ", ")) -ForegroundColor Yellow
    }
    if (-not $SkipReleaseBuild) {
        Write-Host ("Executable: " + (Join-Path $repoRoot "src-tauri\target\release\vic2-launcher.exe"))
    }
}
finally {
    Pop-Location
}
