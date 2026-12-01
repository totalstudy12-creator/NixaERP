<#
.SYNOPSIS
    Automated test suite for scripts/security/scan-secrets.ps1 (14 test cases).
    Uses synthetic runtime-assembled test strings only; never embeds real credentials.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$scannerPath = Join-Path $PSScriptRoot 'scan-secrets.ps1'
if (-not (Test-Path -LiteralPath $scannerPath)) {
    throw "Scanner not found at $scannerPath"
}

$tempRepo = Join-Path ([System.IO.Path]::GetTempPath()) ("nixa-sec-test-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempRepo -Force | Out-Null

$passed = 0
$failed = 0

function Invoke-Scanner {
    param([string]$Repo, [string]$Mode = '-Staged')
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'powershell.exe'
    $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$scannerPath`" $Mode -RepoPath `"$Repo`""
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $out = $proc.StandardOutput.ReadToEnd()
    $err = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()
    return @{
        ExitCode = $proc.ExitCode
        Output   = ($out + "`n" + $err)
    }
}

function Assert-Test {
    param(
        [string]$Name,
        [bool]$Condition,
        [string]$Detail = ''
    )
    if ($Condition) {
        $script:passed++
        Write-Output "PASS: $Name"
    } else {
        $script:failed++
        Write-Output "FAIL: $Name ($Detail)"
    }
}

function Reset-TempRepo {
    param([string]$Repo)
    Push-Location $Repo
    try {
        git reset --hard HEAD | Out-Null
        git clean -fd | Out-Null
    } finally {
        Pop-Location
    }
}

try {
    Push-Location $tempRepo
    git init | Out-Null
    git config user.email "sec-test@nixaerp.local"
    git config user.name "Nixa Security Test"
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'README.md'), "init`n")
    git add README.md
    git commit -m "init" | Out-Null
    Pop-Location

    # Synthetic tokens assembled at runtime so this test file contains zero literal secret patterns
    $synGocsp = 'GOCSPX-' + 'SynthTestSecret9876543210'
    $synAiza  = 'AIza' + 'SySynthTestKey1234567890123456'
    $synPriv  = '-----BEGIN RSA ' + 'PRIVATE KEY-----'
    $synSa    = '{ "type": "service_' + 'account", "private_key": "' + $synPriv + '\nABC" }'
    $synCid   = '123456789012-abcdefghijklmnopqrstuvwxyz123456.apps.' + 'googleusercontent.com'

    # 1. Genuine-format Google OAuth Client Secret is blocked & value redacted
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'oauth.php'), "<?php return ['secret' => '$synGocsp'];`n")
    Push-Location $tempRepo; git add oauth.php; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "1. Google OAuth Client Secret blocked" ($res.ExitCode -ne 0 -and $res.Output -match 'Google OAuth Client Secret')
    Assert-Test "13a. Secret value never printed (GOCSPX)" (-not $res.Output.Contains($synGocsp))
    Reset-TempRepo -Repo $tempRepo

    # 2. Genuine-format GCP API Key is blocked & value redacted
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'gcp.php'), "<?php return '$synAiza';`n")
    Push-Location $tempRepo; git add gcp.php; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "2. GCP API Key blocked" ($res.ExitCode -ne 0 -and $res.Output -match 'GCP API Key')
    Assert-Test "13b. Secret value never printed (AIza)" (-not $res.Output.Contains($synAiza))
    Reset-TempRepo -Repo $tempRepo

    # 3. Private key block is blocked & value redacted
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'cert.txt'), "$synPriv`nMIIEowIBAAK`n")
    Push-Location $tempRepo; git add cert.txt; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "3. Private key block blocked" ($res.ExitCode -ne 0 -and $res.Output -match 'Private Key Block')
    Reset-TempRepo -Repo $tempRepo

    # 4. Service-account credential is detected
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'sa.json'), $synSa)
    Push-Location $tempRepo; git add sa.json; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "4. Service-account credential detected" ($res.ExitCode -ne 0 -and $res.Output -match 'GCP Service Account Credential')
    Reset-TempRepo -Repo $tempRepo

    # 5. Safe .env.example placeholder is accepted
    [System.IO.File]::WriteAllText((Join-Path $tempRepo '.env.example'), "GOOGLE_DRIVE_CLIENT_ID=$synCid`nGOOGLE_DRIVE_CLIENT_SECRET=your-client-secret`n")
    Push-Location $tempRepo; git add .env.example; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "5. Safe .env.example placeholder accepted" ($res.ExitCode -eq 0) $res.Output
    Reset-TempRepo -Repo $tempRepo

    # 6. Standalone public Google OAuth Client ID is not misclassified as a private secret
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'client-id.ts'), "export const GOOGLE_CLIENT_ID = '$synCid';`n")
    Push-Location $tempRepo; git add client-id.ts; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "6. Public Google OAuth Client ID allowed when standalone" ($res.ExitCode -eq 0) $res.Output
    Reset-TempRepo -Repo $tempRepo

    # 7. Harmless generic token-like placeholder string is accepted
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'harmless.ts'), "const api_secret = 'your-placeholder-secret-value-here';`n")
    Push-Location $tempRepo; git add harmless.ts; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "7. Harmless placeholder token string accepted" ($res.ExitCode -eq 0) $res.Output
    Reset-TempRepo -Repo $tempRepo

    # 8. Staged content is inspected even if working tree was later cleaned
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'staged-only.txt'), "secret=$synAiza`n")
    Push-Location $tempRepo; git add staged-only.txt; Pop-Location
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'staged-only.txt'), "clean=true`n")
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "8. Staged index content inspected (not working tree)" ($res.ExitCode -ne 0)
    Reset-TempRepo -Repo $tempRepo

    # 9. Staged new file with spaces in filename is scanned
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'new file with spaces.txt'), "key=$synGocsp`n")
    Push-Location $tempRepo; git add "new file with spaces.txt"; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "9. Staged new file with spaces scanned" ($res.ExitCode -ne 0 -and $res.Output -match 'new file with spaces\.txt')
    Reset-TempRepo -Repo $tempRepo

    # 10. Staged rename is scanned
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'oldname.txt'), "safe`n")
    Push-Location $tempRepo; git add oldname.txt; git commit -m "add oldname" | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $tempRepo 'oldname.txt'), "secret=$synGocsp`n")
    git mv oldname.txt renamed.txt | Out-Null
    git add renamed.txt
    Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "10. Staged rename scanned" ($res.ExitCode -ne 0 -and $res.Output -match 'renamed\.txt')
    Reset-TempRepo -Repo $tempRepo

    # 11. Deleted files do not create false detections
    Push-Location $tempRepo; git rm -q renamed.txt; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "11. Deleted files do not trigger false detections" ($res.ExitCode -eq 0) $res.Output
    Reset-TempRepo -Repo $tempRepo

    # 12. Scanner failure blocks safely (fail-closed)
    $res = Invoke-Scanner -Repo (Join-Path $tempRepo 'nonexistent-dir')
    Assert-Test "12. Scanner error fails closed (exit != 0)" ($res.ExitCode -ne 0)

    # 14. Both LF and CRLF files are scanned accurately (exact line number)
    [System.IO.File]::WriteAllBytes((Join-Path $tempRepo 'crlf.txt'), [System.Text.Encoding]::UTF8.GetBytes("line1`r`nline2`r`n$synAiza`r`n"))
    [System.IO.File]::WriteAllBytes((Join-Path $tempRepo 'lf.txt'), [System.Text.Encoding]::UTF8.GetBytes("line1`n$synGocsp`n"))
    Push-Location $tempRepo; git add crlf.txt lf.txt; Pop-Location
    $res = Invoke-Scanner -Repo $tempRepo
    Assert-Test "14. LF and CRLF files scanned with accurate line numbers" ($res.ExitCode -ne 0 -and $res.Output -match 'crlf\.txt \| Line=3' -and $res.Output -match 'lf\.txt \| Line=2')
    Reset-TempRepo -Repo $tempRepo

    Write-Output ""
    Write-Output "SUMMARY: $passed passed, $failed failed"
    if ($failed -gt 0) { exit 1 }
    exit 0
} finally {
    if (Test-Path -LiteralPath $tempRepo) {
        Remove-Item -LiteralPath $tempRepo -Recurse -Force -ErrorAction SilentlyContinue
    }
}
