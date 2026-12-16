# Construit un APK/AAB de release pointant vers l'API de production.
# Exemple :
#   .\build-release.ps1 -ApiBaseUrl https://vetclinic-api.onrender.com
#   .\build-release.ps1 -ApiBaseUrl https://api.mondomaine.tld -Target appbundle

param(
    [Parameter(Mandatory = $true)]
    [string]$ApiBaseUrl,

    [ValidateSet("apk", "appbundle")]
    [string]$Target = "apk"
)

$ErrorActionPreference = "Stop"

if (-not $ApiBaseUrl.StartsWith("https://")) {
    Write-Warning "L'API n'est pas en HTTPS : les tokens JWT circuleront en clair."
}

Write-Host "Build $Target avec API_BASE_URL=$ApiBaseUrl"
flutter build $Target --release --dart-define=API_BASE_URL=$ApiBaseUrl
