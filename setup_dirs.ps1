$base = 'C:\Users\Judith\Desktop\Social media manager Agent\social_media_agent'
New-Item -ItemType Directory -Force -Path $base | Out-Null
New-Item -ItemType Directory -Force -Path "$base\agents" | Out-Null
New-Item -ItemType Directory -Force -Path "$base\platforms" | Out-Null
New-Item -ItemType Directory -Force -Path "$base\utils" | Out-Null
New-Item -ItemType Directory -Force -Path "$base\data" | Out-Null
New-Item -ItemType Directory -Force -Path "$base\fallback" | Out-Null
New-Item -ItemType Directory -Force -Path "$base\reports" | Out-Null
New-Item -ItemType Directory -Force -Path "$base\logs" | Out-Null
'' | Set-Content "$base\agents\__init__.py"
'' | Set-Content "$base\platforms\__init__.py"
'' | Set-Content "$base\utils\__init__.py"
'' | Set-Content "$base\agents\__init__.py"
Write-Host "All directories and init files created."
