$ErrorActionPreference = 'Stop'

$backendRoot = Split-Path -Parent $PSScriptRoot
$varsPath = Join-Path $backendRoot '.dev.vars'

$trtcSecret = Read-Host 'Enter TRTC secret (input will be visible)'
if ([string]::IsNullOrWhiteSpace($trtcSecret)) {
    throw 'TRTC secret cannot be empty.'
}

$serviceAccountPath = Read-Host 'Enter path to Firebase service-account JSON'
if (-not (Test-Path $serviceAccountPath)) {
    throw "Firebase service-account file not found: $serviceAccountPath"
}

$serviceAccountJson = Get-Content -Raw $serviceAccountPath
$serviceAccount = $serviceAccountJson | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($serviceAccount.client_email) -or
    [string]::IsNullOrWhiteSpace($serviceAccount.private_key)) {
    throw 'Firebase service-account JSON must include client_email and private_key.'
}

$compactServiceAccount = ($serviceAccount | ConvertTo-Json -Compress -Depth 10)
$corsOrigins = Read-Host 'Enter allowed browser origins (comma-separated, or leave empty)'

@(
    'FIREBASE_PROJECT_ID=vexora-7trd'
    "TRTC_SDK_SECRET_KEY=$trtcSecret"
    "FIREBASE_SERVICE_ACCOUNT_JSON=$compactServiceAccount"
    "CORS_ALLOWED_ORIGINS=$corsOrigins"
) | Set-Content -Path $varsPath -Encoding utf8

Write-Host "Local backend variables written to $varsPath"
