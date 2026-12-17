$ErrorActionPreference = "Stop"

$projectDir = $PSScriptRoot
$url = "http://localhost:3000/"
$port = 3000

if (-not (Test-Path -LiteralPath (Join-Path $projectDir "package.json"))) {
  throw "Не найден проект в каталоге: $projectDir"
}

try {
  $alreadyRunning = Test-NetConnection -ComputerName "localhost" -Port $port -InformationLevel Quiet
} catch {
  $alreadyRunning = $false
}

if (-not $alreadyRunning) {
  Start-Process -FilePath "cmd.exe" -WorkingDirectory $projectDir -ArgumentList @(
    "/k",
    "cd /d `"$projectDir`" && npm start"
  ) -WindowStyle Minimized | Out-Null

  for ($i = 0; $i -lt 60; $i++) {
    try {
      $ok = Test-NetConnection -ComputerName "localhost" -Port $port -InformationLevel Quiet
      if ($ok) { break }
    } catch {}
    Start-Sleep -Seconds 1
  }
}

Start-Process $url | Out-Null
