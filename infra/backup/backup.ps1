param(
  [string]$BackupRoot = ".\backups"
)

$ErrorActionPreference = "Stop"
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$dest = Join-Path $BackupRoot $timestamp
New-Item -ItemType Directory -Path $dest -Force | Out-Null

if (Test-Path ".\data\pglite") {
  Compress-Archive -Path ".\data\pglite\*" -DestinationPath (Join-Path $dest "pglite-db.zip") -Force
}
if (Test-Path ".\data\storage") {
  Compress-Archive -Path ".\data\storage\*" -DestinationPath (Join-Path $dest "storage-evidencias.zip") -Force
}

$hashes = Get-ChildItem -Path $dest -File | ForEach-Object {
  $h = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash.ToLower()
  "$h  $($_.Name)"
}
$hashes | Set-Content -Path (Join-Path $dest "SHA256SUMS.txt") -Encoding UTF8
Write-Host "Backup local concluído e assinado com SHA-256 em: $dest"
