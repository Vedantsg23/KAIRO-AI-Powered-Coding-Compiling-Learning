<#
.SYNOPSIS
  Checks what KAIRO needs on Windows (virtualization, WSL 2, Docker) and says what to do next.

.DESCRIPTION
  Read-only by default: it only looks and prints. With -Fix, started from PowerShell opened with
  "Run as administrator", it switches on the two Windows features WSL 2 needs, with the commands from
  Microsoft's WSL guide (dism.exe ... Microsoft-Windows-Subsystem-Linux and VirtualMachinePlatform), and if
  the hypervisor is switched off at start-up it runs "bcdedit /set hypervisorlaunchtype auto" (from Docker's
  troubleshooting guide). Windows must be restarted after that. WSL is asked with a 30-second time limit, so
  the check also finishes when WSL hangs ("WSL is unresponsive" in Docker Desktop). See docs/windows.md.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\check.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\check.ps1 -Fix
#>
param([switch]$Fix)

$ErrorActionPreference = 'Continue'
$next = New-Object System.Collections.Generic.List[string]

function Say-Ok([string]$Text) { Write-Host "  [ok]   $Text" -ForegroundColor Green }
function Say-Todo([string]$Text) { Write-Host "  [todo] $Text" -ForegroundColor Yellow }
function Say-Info([string]$Text) { Write-Host "         $Text" }

# Runs wsl.exe with a time limit. When the WSL service hangs, wsl.exe never returns, and Docker Desktop shows
# "WSL is unresponsive"; without a limit this check would hang the same way.
function Invoke-WslWithTimeout([string]$Arguments, [int]$Seconds) {
    $out = [System.IO.Path]::GetTempFileName()
    $err = [System.IO.Path]::GetTempFileName()
    try {
        $process = Start-Process -FilePath 'wsl.exe' -ArgumentList $Arguments -NoNewWindow -PassThru `
            -RedirectStandardOutput $out -RedirectStandardError $err
        $null = $process.Handle   # keeps the exit code readable once the process has ended
        if (-not $process.WaitForExit($Seconds * 1000)) {
            try { $process.Kill() } catch { }
            return [pscustomobject]@{ TimedOut = $true; ExitCode = -1; Text = '' }
        }
        $text = ((Get-Content -Raw $out) + (Get-Content -Raw $err)) -replace "`0", ''
        return [pscustomobject]@{ TimedOut = $false; ExitCode = $process.ExitCode; Text = $text }
    } finally {
        Remove-Item -ErrorAction SilentlyContinue $out, $err
    }
}

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

Write-Host ""
Write-Host "KAIRO on Windows: checking what WSL 2 and Docker need" -ForegroundColor Cyan
Write-Host ""

# 1. Windows version: WSL 2 needs Windows 11, or Windows 10 build 18362 or later.
$os = Get-CimInstance Win32_OperatingSystem
$build = [int]$os.BuildNumber
if ($build -ge 18362) {
    Say-Ok "Windows build $build can run WSL 2"
} else {
    Say-Todo "Windows build $build is too old for WSL 2 (it needs build 18362 or later)"
    $next.Add("Update Windows (Settings > Windows Update), then run this check again")
}

# 2. Virtualization in the BIOS/UEFI.
$computer = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
if ($computer.HypervisorPresent) {
    Say-Ok "Virtualization is on (a hypervisor is already running)"
} elseif ($cpu.VirtualizationFirmwareEnabled) {
    Say-Ok "Virtualization is enabled in the BIOS/UEFI"
} else {
    Say-Todo "Virtualization looks switched off (Task Manager > Performance > CPU > Virtualization)"
    $next.Add("Restart into the BIOS/UEFI setup and turn on Intel Virtualization Technology (VT-x) or AMD SVM Mode")
}

# 3. The two Windows features (reading them needs an administrator PowerShell).
$features = @('Microsoft-Windows-Subsystem-Linux', 'VirtualMachinePlatform')
$missing = New-Object System.Collections.Generic.List[string]
if ($isAdmin) {
    foreach ($name in $features) {
        $feature = Get-WindowsOptionalFeature -Online -FeatureName $name -ErrorAction SilentlyContinue
        if ($feature -and $feature.State -eq 'Enabled') {
            Say-Ok "$name is enabled"
        } else {
            $state = if ($feature) { $feature.State } else { 'not found' }
            Say-Todo "$name is $state"
            $missing.Add($name)
        }
    }
} else {
    Say-Info "To check the Windows features too, open PowerShell with 'Run as administrator' and run this again."
}

# 3b. The hypervisor has to start with Windows (Docker's troubleshooting guide). Reading it needs an administrator.
$hypervisorOff = $false
if ($isAdmin) {
    $boot = (& bcdedit.exe /enum '{current}' 2>&1 | Out-String)
    if ($boot -match '(?im)^\s*hypervisorlaunchtype\s+Off\s*$') {
        Say-Todo "The hypervisor is switched off at start-up (hypervisorlaunchtype Off)"
        $hypervisorOff = $true
    } elseif ($boot -match '(?im)^\s*hypervisorlaunchtype\s+(\S+)') {
        Say-Ok "The hypervisor starts with Windows (hypervisorlaunchtype $($Matches[1]))"
    }
}

# 4. WSL itself, with a time limit.
$env:WSL_UTF8 = '1'   # plain text output from wsl.exe
if (Get-Command wsl.exe -ErrorAction SilentlyContinue) {
    $wsl = Invoke-WslWithTimeout '--status' 30
    if ($wsl.TimedOut) {
        Say-Todo "WSL does not answer: 'wsl --status' gave no reply in 30 seconds (Docker calls this 'WSL is unresponsive')"
        $next.Add("If 'wsl --status' asks you to repair WSL, run it yourself in an administrator PowerShell and press a key")
        $next.Add("Restart Windows (Start > Power > Restart, not Shut down), then run this check again")
        $next.Add("Still no answer? In an administrator PowerShell: taskkill /f /im wslservice.exe   then   wsl --update   then restart Windows (docs\windows.md: 'If Docker Desktop then says WSL is unresponsive')")
        $next.Add("If WSL stays broken, run KAIRO online or in a GitHub Codespace (docs\windows.md: 'When Docker cannot run on this PC')")
    } elseif ($wsl.Text -match 'REGDB_E_CLASSNOTREG|E_ACCESSDENIED|corrupted') {
        Say-Todo "WSL's installation is broken:"
        foreach ($line in ($wsl.Text -split "`r?`n")) {
            if ($line.Trim()) { Say-Info $line.Trim() }
        }
        $next.Add("In an administrator PowerShell run: wsl --shutdown   and press a key when WSL offers to repair itself, then restart Windows")
        $next.Add("If it comes back, see docs\windows.md: 'When WSL itself is broken'; meanwhile run KAIRO online or in a GitHub Codespace")
    } elseif ($wsl.ExitCode -eq 0) {
        Say-Ok "WSL answers (wsl --status):"
        foreach ($line in ($wsl.Text -split "`r?`n")) {
            if ($line.Trim()) { Say-Info $line.Trim() }
        }
    } else {
        Say-Todo "WSL is not ready yet:"
        foreach ($line in ($wsl.Text -split "`r?`n")) {
            if ($line.Trim()) { Say-Info $line.Trim() }
        }
        $next.Add("Run: wsl --update   (after the Windows features are on and Windows was restarted)")
    }
} else {
    Say-Todo "WSL is not installed"
    $next.Add("Run in an administrator PowerShell: wsl --install --no-distribution   then restart Windows")
}

# 5. Docker (only for Way A, Docker Desktop).
if (Get-Command docker.exe -ErrorAction SilentlyContinue) {
    & docker.exe info --format '{{.ServerVersion}}' *> $null
    if ($LASTEXITCODE -eq 0) {
        Say-Ok "Docker's engine is running"
    } else {
        Say-Todo "Docker Desktop is installed but its engine is not running"
        $next.Add("Start Docker Desktop and wait until it says 'Engine running'")
    }
} else {
    Say-Info "Docker Desktop is not installed (that is fine for Way B: Ubuntu in WSL, see docs/windows.md)"
}

# Optional fix: the two features and the hypervisor at start-up, then a restart.
if ($missing.Count -gt 0 -or $hypervisorOff) {
    if ($Fix) {
        Write-Host ""
        if ($missing.Count -gt 0) {
            Write-Host "Switching on: $($missing -join ', ')" -ForegroundColor Cyan
            foreach ($name in $missing) {
                & dism.exe /online /enable-feature /featurename:$name /all /norestart
            }
        }
        if ($hypervisorOff) {
            Write-Host "Starting the hypervisor with Windows: bcdedit /set hypervisorlaunchtype auto" -ForegroundColor Cyan
            & bcdedit.exe /set hypervisorlaunchtype auto
        }
        $next.Insert(0, "Restart Windows now (Start > Power > Restart), then run: wsl --update")
    } else {
        $next.Insert(0, "Run this script again with -Fix from an administrator PowerShell (or the commands in docs\windows.md), then restart Windows")
    }
} elseif ($Fix -and -not $isAdmin) {
    Write-Host ""
    Write-Host "-Fix needs PowerShell opened with 'Run as administrator'." -ForegroundColor Red
}

Write-Host ""
if ($next.Count -eq 0) {
    Write-Host "Everything KAIRO needs looks ready." -ForegroundColor Green
    Write-Host "Next, in the KAIRO folder:  docker compose --profile images build   then   docker compose up -d"
    Write-Host "and open http://localhost:8080"
} else {
    Write-Host "What to do next:" -ForegroundColor Cyan
    $i = 1
    foreach ($step in $next) {
        Write-Host "  $i. $step"
        $i++
    }
}
Write-Host ""
