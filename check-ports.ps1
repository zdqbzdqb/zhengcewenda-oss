$connection3000 = Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue
$connection5173 = Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue
$connection7687 = Get-NetTCPConnection -LocalPort 7687 -ErrorAction SilentlyContinue
$connection8000 = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue

Write-Host "Port 3000 (Backend):" $connection3000.Count "connections"
Write-Host "Port 5173 (Frontend):" $connection5173.Count "connections"
Write-Host "Port 7687 (Neo4j):" $connection7687.Count "connections"
Write-Host "Port 8000 (ChromaDB):" $connection8000.Count "connections"
