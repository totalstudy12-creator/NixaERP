<#
.SYNOPSIS
    NixaERP Secret Scanner (Staged / Tracked / Repository Audit).
    Scans Git index staged content or tracked files without printing secret values.
#>
[CmdletBinding()]
param(
    [switch]$Staged,
    [switch]$Tracked,
    [string]$RepoPath = (Get-Location).Path
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Get-ShannonEntropy {
    param([string]$InputString)
    if ([string]::IsNullOrEmpty($InputString)) { return 0.0 }
    $freq = @{}
    foreach ($ch in $InputString.ToCharArray()) {
        if ($freq.ContainsKey($ch)) { $freq[$ch]++ } else { $freq[$ch] = 1 }
    }
    $len = [double]$InputString.Length
    $entropy = 0.0
    foreach ($count in $freq.Values) {
        $p = $count / $len
        $entropy -= $p * [Math]::Log($p, 2.0)
    }
    return $entropy
}

function Test-IsPlaceholder {
    param([string]$Value)
    return $Value -match '(?i)(your[-_]|placeholder|example|dummy|changeme|replace[-_]?me|test[-_]?only|\*{4,}|x{6,}|<[^>]+>)'
}

function Test-IsExampleFile {
    param([string]$Path)
    return $Path -match '(^|/)(\.env\.example)$'
}

function Get-GitNulList {
    param(
        [string]$Repo,
        [string[]]$GitArgs
    )
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'git'
    $psi.WorkingDirectory = $Repo
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.Arguments = ($GitArgs -join ' ')

    $proc = [System.Diagnostics.Process]::Start($psi)
    $stdout = $proc.StandardOutput.ReadToEnd()
    $stderr = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()

    if ($proc.ExitCode -ne 0) {
        throw "Git command failed (exit $($proc.ExitCode)): $stderr"
    }

    if ([string]::IsNullOrEmpty($stdout)) {
        return @()
    }

    return @($stdout.Split([char]0) | Where-Object { $_ -ne '' })
}

function Get-StagedFileBytes {
    param(
        [string]$Repo,
        [string]$RelPath
    )
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'git'
    $psi.WorkingDirectory = $Repo
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.Arguments = "-c core.quotepath=false show `":$RelPath`""

    $proc = [System.Diagnostics.Process]::Start($psi)
    $ms = New-Object System.IO.MemoryStream
    $proc.StandardOutput.BaseStream.CopyTo($ms)
    $stderr = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()

    if ($proc.ExitCode -ne 0) {
        throw "Failed to read staged blob for '$RelPath': $stderr"
    }

    return ,$ms.ToArray()
}

try {
    if (-not $Staged -and -not $Tracked) {
        $Staged = $true
    }

    $binaryExtensions = @(
        '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svgz',
        '.woff', '.woff2', '.ttf', '.eot', '.otf',
        '.pdf', '.zip', '.gz', '.tar', '.7z', '.rar',
        '.exe', '.dll', '.so', '.dylib', '.bin', '.sqlite', '.db',
        '.mp3', '.mp4', '.wav', '.avi', '.mov'
    )

    $rules = @(
        @{ Name = 'google-oauth-client-secret'; Category = 'Google OAuth Client Secret'; Severity = 'critical'; Regex = 'GOCSPX-[0-9A-Za-z_-]{10,}' },
        @{ Name = 'gcp-api-key'; Category = 'GCP API Key'; Severity = 'critical'; Regex = 'AIza[0-9A-Za-z_-]{20,}' },
        @{ Name = 'gcp-service-account'; Category = 'GCP Service Account Credential'; Severity = 'critical'; Regex = '"type"\s*:\s*"service_account"|"private_key"\s*:\s*"-----BEGIN' },
        @{ Name = 'private-key-block'; Category = 'Private Key Block'; Severity = 'critical'; Regex = '-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----' },
        @{ Name = 'github-token'; Category = 'GitHub Token'; Severity = 'critical'; Regex = '(ghp|gho|ghu|ghs)_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,}' },
        @{ Name = 'openai-project-key'; Category = 'OpenAI API Key'; Severity = 'critical'; Regex = 'sk-proj-[0-9A-Za-z_-]{20,}' },
        @{ Name = 'aws-access-key-id'; Category = 'AWS Access Key ID'; Severity = 'critical'; Regex = '(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}(?![A-Za-z0-9])' },
        @{ Name = 'slack-token'; Category = 'Slack Token'; Severity = 'high'; Regex = 'xox[baprs]-[0-9A-Za-z-]{10,}' }
    )

    $files = @(if ($Staged) {
        Get-GitNulList -Repo $RepoPath -GitArgs @('-c', 'core.quotepath=false', 'diff', '--cached', '-z', '--name-only', '--diff-filter=ACMR')
    } else {
        Get-GitNulList -Repo $RepoPath -GitArgs @('-c', 'core.quotepath=false', 'ls-files', '-z')
    })

    $findings = New-Object System.Collections.Generic.List[object]

    foreach ($relPath in $files) {
        $ext = [System.IO.Path]::GetExtension($relPath).ToLowerInvariant()
        if ($binaryExtensions -contains $ext) {
            continue
        }

        [byte[]]$bytes = if ($Staged) {
            Get-StagedFileBytes -Repo $RepoPath -RelPath $relPath
        } else {
            $fullPath = Join-Path $RepoPath $relPath
            if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) { continue }
            ,[System.IO.File]::ReadAllBytes($fullPath)
        }

        if ($bytes.Length -eq 0) { continue }

        # Skip binary blobs containing NUL bytes
        $hasNul = $false
        $probeLen = [Math]::Min($bytes.Length, 8192)
        for ($i = 0; $i -lt $probeLen; $i++) {
            if ($bytes[$i] -eq 0) { $hasNul = $true; break }
        }
        if ($hasNul) { continue }

        $text = [System.Text.Encoding]::UTF8.GetString($bytes)
        $lines = @($text -split "\r?\n")
        $isExample = Test-IsExampleFile -Path $relPath
        $hasSecretContext = $text -match '(GOCSPX-|-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----|"private_key"\s*:)'

        for ($idx = 0; $idx -lt $lines.Count; $idx++) {
            $line = $lines[$idx]
            $lineNo = $idx + 1

            foreach ($rule in $rules) {
                if ($line -match $rule.Regex) {
                    $findings.Add([PSCustomObject]@{
                        File     = $relPath
                        Line     = $lineNo
                        Category = $rule.Category
                        Rule     = $rule.Name
                        Severity = $rule.Severity
                    })
                }
            }

            # Google OAuth Client ID: public identifier unless paired with private secret material in the same file
            if ($line -match '[0-9]{6,}-[0-9A-Za-z_]{16,}\.apps\.googleusercontent\.com' -and -not $isExample -and $hasSecretContext) {
                $findings.Add([PSCustomObject]@{
                    File     = $relPath
                    Line     = $lineNo
                    Category = 'Google OAuth Client ID (paired with private secret)'
                    Rule     = 'google-oauth-client-id-paired'
                    Severity = 'high'
                })
            }

            # High-entropy secret assignment check (skips .env.example and safe placeholders)
            if (-not $isExample -and $line -match '(?i)(client_secret|api_secret|private_key|secret_key|access_token|refresh_token|db_password|smtp_password)\s*[:=]\s*["'']([A-Za-z0-9+/_\-=.]{24,})["'']') {
                $candidate = $matches[2]
                if (-not (Test-IsPlaceholder -Value $candidate)) {
                    $entropy = Get-ShannonEntropy -InputString $candidate
                    if ($entropy -ge 3.6) {
                        $findings.Add([PSCustomObject]@{
                            File     = $relPath
                            Line     = $lineNo
                            Category = 'High-Entropy Secret Assignment'
                            Rule     = 'generic-high-entropy-secret'
                            Severity = 'high'
                        })
                    }
                }
            }
        }
    }

    if ($findings.Count -gt 0) {
        [Console]::Error.WriteLine("SECURITY SCAN FAILED: $($findings.Count) potential secret(s) detected. Commit/scan aborted (values redacted).")
        foreach ($f in $findings) {
            Write-Output ("FINDING | File={0} | Line={1} | Category={2} | Rule={3} | Severity={4}" -f $f.File, $f.Line, $f.Category, $f.Rule, $f.Severity)
        }
        exit 1
    }

    Write-Output "SECURITY SCAN PASSED: 0 secrets detected across $($files.Count) file(s)."
    exit 0
} catch {
    [Console]::Error.WriteLine("SCANNER ERROR (fail-closed): " + $_.Exception.Message)
    exit 1
}
