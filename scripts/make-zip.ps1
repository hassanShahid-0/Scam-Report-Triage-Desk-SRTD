# Builds the submission file release\CS301L_<RollNo>_ScamReportTriageDesk.zip. Run from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\make-zip.ps1 -RollNo <roll number of the group leader>
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[A-Za-z0-9-]+$')]
  [string]$RollNo
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Everything Git knows or would accept. Because of .gitignore that leaves out node_modules, dist, .env and uploads.
$files = git -c core.quotepath=off ls-files --cached --others --exclude-standard | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Sort-Object -Unique
if ($LASTEXITCODE -ne 0) { throw 'Git could not list the files. Run this in the cloned repository.' }

$secret = $files | Where-Object { $_ -match '(^|/)(\.env(\..+)?|node_modules|dist|uploads)(/|$)' -and $_ -notmatch '\.env\.example$' }
if ($secret) { throw "These files must not be handed in, remove them from Git first: $($secret -join ', ')" }

$required = 'frontend/package.json', 'backend/package.json', 'backend/src/database/migrations', 'backend/src/database/seeds',
  'database/schema.sql', 'postman/SRTD.postman_collection.json', 'docs/Project_Report.pdf', 'docker-compose.yml', 'README.md'
foreach ($path in $required) {
  if (-not ($files | Where-Object { $_ -eq $path -or $_.StartsWith("$path/") })) { throw "Missing: $path" }
}

$name = "CS301L_${RollNo}_ScamReportTriageDesk"
New-Item -ItemType Directory -Force 'release' | Out-Null
$target = Join-Path $root "release\$name.zip"
if (Test-Path $target) { Remove-Item $target }
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($target, 'Create')
try {
  foreach ($file in $files) {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $root $file), "$name/$file", 'Optimal') | Out-Null
  }
} finally { $zip.Dispose() }
Write-Host ("Created release\{0}.zip: {1} files, {2:N1} MB" -f $name, @($files).Count, ((Get-Item $target).Length / 1MB))

# Things only the team can fill in.
$open = @()
if (Select-String -Path 'LINKS.txt' -Pattern 'YOUR-' -Quiet) { $open += 'LINKS.txt: links of the deployment' }
if (Select-String -Path 'docs\report\Project_Report.html' -Pattern 'class="fill"' -Quiet) { $open += 'docs\report\Project_Report.html: names, roll numbers and links (then rebuild the PDF)' }
if ($open) { Write-Host "Still to fill in:`n  $($open -join "`n  ")" -ForegroundColor Yellow }
