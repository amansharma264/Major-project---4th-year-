# Run locally when signing in. DPAPI restricts decryption to the provisioning account.
$ErrorActionPreference = 'Stop'
$path = Join-Path $env:LOCALAPPDATA 'TripleShield\cloud-access.dpapi'
$secure = Get-Content -LiteralPath $path | ConvertTo-SecureString
$value = [Net.NetworkCredential]::new('', $secure).Password
Set-Clipboard -Value $value
Write-Host 'Cloud key copied. Paste it into the owner sign-in field within 30 seconds.'
try {
    Start-Sleep -Seconds 30
} finally {
    if ((Get-Clipboard -Raw) -ceq $value) { Set-Clipboard -Value '' }
    Remove-Variable value
}
