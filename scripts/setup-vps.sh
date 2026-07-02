#!/bin/bash
# Run this ONCE on your Hetzner VPS as root (or sudo).
# Sets up Node.js, PM2, Chromium (for Remotion), and Caddy.

set -e

echo "=== Installing Node.js 20 ==="
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs

echo "=== Installing PM2 ==="
npm install -g pm2

echo "=== Installing Chromium (for Remotion video rendering) ==="
apt-get install -y chromium-browser || apt-get install -y chromium

echo "=== Installing Caddy (HTTPS reverse proxy) ==="
apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y caddy

echo "=== Creating app directory ==="
mkdir -p /var/www/social-media-agent/public/generated

echo "=== Enabling PM2 on reboot ==="
pm2 startup systemd -u root --hp /root

echo ""
echo "=== VPS setup complete ==="
echo "Next: run deploy.sh from your local machine."
