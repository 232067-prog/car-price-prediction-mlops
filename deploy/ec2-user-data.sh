#!/bin/bash
# AWS EC2 bootstrap script (Ubuntu 24.04 / 22.04).
# Paste into: EC2 > Launch instance > Advanced details > User data.
# It installs Docker Engine + Compose plugin, clones the repo and starts the stack.
# Progress log on the instance: /var/log/autovaluate-setup.log
set -euxo pipefail
exec > >(tee -a /var/log/autovaluate-setup.log) 2>&1

REPO_URL="https://github.com/232067-prog/car-price-prediction-mlops.git"
APP_DIR="/opt/autovaluate"

# 1. 2 GB swap so the Next.js / scikit-learn builds survive on a 1 GB free-tier instance
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 2. Docker Engine + Compose plugin (official Docker apt repository)
apt-get update -y
apt-get install -y ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
usermod -aG docker ubuntu

# 3. Public IP of this instance (IMDSv2), baked into the frontend's API URL
TOKEN=$(curl -sX PUT "http://169.254.169.254/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")
PUBLIC_IP=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/public-ipv4)

# 4. Clone and configure
rm -rf "$APP_DIR"
git clone "$REPO_URL" "$APP_DIR"
cd "$APP_DIR"
cp .env.example .env
sed -i "s|^NEXT_PUBLIC_API_URL=.*|NEXT_PUBLIC_API_URL=http://${PUBLIC_IP}:8000|" .env
sed -i "s|^FRONTEND_PORT=.*|FRONTEND_PORT=80|" .env
chown -R ubuntu:ubuntu "$APP_DIR"

# 5. Single-command multi-service deployment
docker compose up -d --build
docker compose ps

echo "DONE. Frontend: http://${PUBLIC_IP}  |  PHP API: http://${PUBLIC_IP}:8000/health"
