#!/bin/bash
# Deploy to Hetzner VPS.
# Run from your local machine: bash scripts/deploy.sh
#
# Requirements:
#   - SSH access to the VPS (ssh root@VPS_IP works without password)
#   - .env.production file exists locally (copy from .env.local, update for prod)

set -e

VPS_IP="YOUR_VPS_IP"          # ← replace with your Hetzner IP
VPS_USER="root"
APP_DIR="/var/www/social-media-agent"

echo "=== Syncing code to VPS ==="
rsync -avz --delete \
  --exclude 'node_modules' \
  --exclude '.next' \
  --exclude 'public/generated' \
  --exclude '.env.local' \
  --exclude '.telegram-offset' \
  --exclude '*.log' \
  . "${VPS_USER}@${VPS_IP}:${APP_DIR}/"

echo "=== Copying .env.production to VPS ==="
scp .env.production "${VPS_USER}@${VPS_IP}:${APP_DIR}/.env.production"

echo "=== Building and restarting on VPS ==="
ssh "${VPS_USER}@${VPS_IP}" bash << 'REMOTE'
  set -e
  cd /var/www/social-media-agent

  # Link production env
  ln -sf .env.production .env.local

  # Install dependencies
  npm install --production=false

  # Run database migrations
  npx prisma db push

  # Build Next.js
  npm run build

  # Start or restart with PM2
  pm2 startOrRestart ecosystem.config.js --update-env

  # Save PM2 process list (persists across reboots)
  pm2 save

  echo "Deploy complete."
REMOTE

echo ""
echo "=== Deploy done ==="
echo "App running at https://$VPS_IP (or your domain)"
echo "Check status: ssh ${VPS_USER}@${VPS_IP} 'pm2 status'"
echo "View logs:    ssh ${VPS_USER}@${VPS_IP} 'pm2 logs social-media-agent'"
