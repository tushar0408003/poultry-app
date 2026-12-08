# Deploy the API on an Oracle Cloud Always Free VM

The API runs in Docker on the VM, with Caddy in front for HTTPS. MongoDB stays on Atlas.
Files used: `backend/Dockerfile`, `backend/compose.yaml`, `backend/Caddyfile`.

## 1. Create the VM

1. Oracle Cloud console → **Compute → Instances → Create instance**.
2. Region: **Mumbai** or **Hyderabad** (close to users and to the Atlas cluster).
3. Image: **Canonical Ubuntu 24.04**.
4. Shape: **Ampere → VM.Standard.A1.Flex**, 1 OCPU / 6 GB is plenty (Always Free allows up to 4 / 24 GB).
   If it says "Out of host capacity", try another availability domain or retry later.
   Avoid the 1 GB AMD micro shape: building the image can run out of memory.
5. Add your SSH public key, create, then note the **public IP**.

## 2. Open ports 80 and 443

Two firewalls, both needed:

1. **Oracle side**: Instance → subnet → **Security List → Add Ingress Rules**:
   source `0.0.0.0/0`, TCP, destination ports `80,443`.
2. **Inside the VM** (Oracle's Ubuntu image blocks everything except SSH):
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

## 3. Get a domain name

Caddy needs a domain for the HTTPS certificate (Android blocks plain HTTP).
- Own a domain: add an **A record** pointing to the VM's public IP.
- No domain: use a free one, e.g. **DuckDNS** (`yourname.duckdns.org` → VM IP).

## 4. Allow the VM in MongoDB Atlas

Atlas → **Network Access → Add IP Address** → the VM's public IP.

## 5. Install Docker and start the API

```bash
ssh ubuntu@<VM_IP>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && exit   # log in again so the group applies

ssh ubuntu@<VM_IP>
git clone <your repo URL> poultry && cd poultry/backend
cp .env.example .env && nano .env
```

Set in `.env`:

```
NODE_ENV=production
MONGODB_URI=<Atlas connection string>
JWT_SECRET=<node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
ADMIN_USERNAME=...
ADMIN_PASSWORD=...
DOMAIN=api.example.com
```

Then:

```bash
docker compose up -d --build
docker compose logs -f api            # wait for "API listening"
curl https://api.example.com/health   # from your PC
```

## 6. Point the app at the new server

In `mobile/eas.json`, set `EXPO_PUBLIC_API_URL` to `https://<DOMAIN>` and make a new build.
Keep Render running until the new build is installed everywhere, then delete it.

## Updating

```bash
cd ~/poultry && git pull && cd backend && docker compose up -d --build
```

Containers restart automatically after a crash or VM reboot (`restart: unless-stopped`).

## Things to watch

- **Idle reclaim**: Oracle may stop Always Free VMs that stay almost idle for 7 days.
  Converting the account to Pay As You Go (still free within limits) avoids this.
- **Security updates**: `sudo apt update && sudo apt upgrade -y` now and then, or enable
  `unattended-upgrades` (on by default in Ubuntu).
- **Disk**: old images pile up; `docker image prune -f` after updates.
