$proc = Get-Process node -ErrorAction SilentlyContinue
if ($proc) {
    Write-Host "Node processes running:"
    $proc | Select-Object Id, StartTime
} else {
    Write-Host "No node process running"
}
