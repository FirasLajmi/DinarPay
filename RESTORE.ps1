# Puts every file back into its real folder. Run it by double-clicking RESTORE.bat
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $here "dinar-pay"
New-Item -ItemType Directory -Force -Path $out | Out-Null
Get-ChildItem -LiteralPath $here -Force -File | Where-Object { $_.Name -ne "RESTORE.ps1" -and $_.Name -ne "RESTORE.bat" -and $_.Name -ne "README_FLAT.txt" } | ForEach-Object {
  $rel = $_.Name -replace "__", "\"
  $dest = Join-Path $out $rel
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
  Copy-Item -LiteralPath $_.FullName -Destination $dest -Force
}
Write-Host "Done. Your project is in the folder: $out"
