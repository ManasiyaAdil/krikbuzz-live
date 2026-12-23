# Azure for Students Deployment Guide — Krikbuzz Live ($0.00 Budget)

This guide deploys the **complete single-origin stack** (Node.js 22 + Express + Native WebSockets + Cricket Simulator + React SPA + local PostgreSQL 18 + local Redis 7 + Caddy auto-HTTPS/WSS) on **Azure for Students** with **zero credit card** and **zero out-of-pocket cost**.

## 1. Cost & Resource Estimate (2026-12-23 → 2027-01-31, 39 Days)

Azure for Students provides **$100 USD credit (12 months, NO credit card, hard stop at $0)** plus **750 hours/month free** for select 1 GiB burstable VMs (`Standard_B1s` / `Standard_B2ats_v2`) and **100 GB/month free internet egress**.

| Option | VM Size | RAM / vCPU | Est. 39-Day Cost (from $100 Credit) | Remaining Credit | Recommendation |
|---|---|---|---|---|---|
| **Recommended (Zero OOM)** | `Standard_B2s` (`centralindia`) | 4 GiB / 2 vCPU | ~$39 compute + ~$3 disk (30 GB E4) + ~$4.70 IPv4 ≈ **~$46.70** | **~$53 left** | Best headroom for builds, restore, Postgres, Redis & 50+ WSS clients |
| **Recommended (Singapore)** | `Standard_B2s` (`southeastasia`) | 4 GiB / 2 vCPU | ~$49.50 compute + ~$3 disk + ~$4.70 IPv4 ≈ **~$57.20** | **~$43 left** | Lowest latency to Singapore |
| **Min-Credit Free VM** | `Standard_B1s` or `Standard_B2ats_v2` | 1 GiB / 1–2 vCPU (+ 2 GB swap) | **$0 compute** (750 hrs/mo free) + ~$3 disk + ~$4.70 IPv4 ≈ **~$7.70** | **~$92 left** | Maximum longevity if you want to keep the VM running many months |

*Strictly zero out-of-pocket: **do NOT upgrade** your Azure for Students subscription to Pay-As-You-Go.*

---

## 2. Student Verification & Sign-Up (Manual Step — No Card!)

1. Go to **https://azure.microsoft.com/en-us/free/students/** (specifically the **Students** page — *not* the standard Azure Free Trial, which asks for a card).
2. Click **Start free** and sign in with your Microsoft account.
3. Verify your student status using your **accredited university email** (or connect your **GitHub Student Developer Pack**).
4. Confirm in **Azure Portal → Education Hub** that your subscription shows:
   - Offer: **Azure for Students**
   - Available credit: **$100.00**
   - Spending limit: **On** (hard stop, cannot bill)

---

## 3. Create the Linux VM (Azure Portal)

1. Navigate to **Virtual machines → Create → Azure virtual machine**.
2. Configure:
   - **Subscription:** Azure for Students
   - **Resource group:** Create new → `rg-krikbuzz-live`
   - **Virtual machine name:** `vm-krikbuzz-live`
   - **Region:** `Central India` (or `Southeast Asia`)
   - **Image:** `Ubuntu Server 24.04 LTS - x64 Gen2`
   - **Size:** `Standard_B2s` *(recommended, 4 GiB RAM)* — or `Standard_B1s` / `Standard_B2ats_v2` *(free 750 hrs/mo)*
   - **Authentication type:** SSH public key (download the `.pem` key safely — never commit it!)
   - **Inbound ports:** Allow **SSH (22)**, **HTTP (80)**, **HTTPS (443)**
3. On **Disks**:
   - **OS disk size:** `30 GiB`, **Standard SSD (locally-redundant)** (saves credit vs Premium SSD).
4. On **Networking**:
   - Keep **Public IP:** Create new (Standard SKU, Static).
5. Click **Review + create → Create**.
6. Once created, open **vm-krikbuzz-live → Public IP address → Configuration**:
   - Set **DNS name label** to e.g. `krikbuzz-live` (or `krikbuzz-live-adil` if taken).
   - Your **FREE public HTTPS/WSS hostname** is:
     `https://<label>.<region>.cloudapp.azure.com`
   - *(Tip: set a free email alert in **Cost Management + Billing → Budgets** at `$60` and `$85` so you track credit usage.)*

---

## 4. Deploy the Complete Stack (One Script!)

Connect over SSH from Windows PowerShell (replace `<KEY>`, `<USER>`, `<HOSTNAME>`):

```powershell
ssh -i "$HOME\Downloads\vm-krikbuzz-live_key.pem" azureuser@<HOSTNAME>
```

On the VM, run:

```bash
git clone https://github.com/ManasiyaAdil/krikbuzz-live.git /tmp/kb-init
sudo PUBLIC_HOSTNAME="<HOSTNAME>" bash /tmp/kb-init/deploy/azure/setup-vm.sh
rm -rf /tmp/kb-init
```

This idempotently installs Node.js 22 LTS, PostgreSQL 18 (matching Neon's 18.x major version, loopback-only), Redis 7 (loopback-only + generated password + AOF), Caddy (automatic Let's Encrypt HTTPS/WSS), UFW firewall (`22/80/443` only), clones `main` into `/opt/krikbuzz-live`, builds backend + frontend, and registers `krikbuzz-live.service`.

---

## 5. Populate Secrets Securely (Never Through GitHub!)

On the VM:

```bash
sudo nano /etc/krikbuzz-live/backend.env
```

Replace only the 4 blank/placeholder values (everything else — local DB password, Redis password, JWT secret, CORS origin — is already securely generated!):
- `GEMINI_API_KEY` (your Gemini API key)
- `VAPID_PUBLIC_KEY` (your VAPID public key)
- `VAPID_PRIVATE_KEY` (your VAPID private key)
- `VAPID_SUBJECT` (`mailto:<your-email>`)

Save and close (`Ctrl+O`, `Enter`, `Ctrl+X`).

---

## 6. Safe Read-Only Backup & Migration from Neon (Preserves Ball History!)

**Stop your local Windows server on port 4000 first** so ball sequence numbers don't diverge during cutover.

On the VM, run:

```bash
sudo bash /opt/krikbuzz-live/deploy/azure/backup-and-migrate-neon.sh
```

When prompted, paste your Neon `DATABASE_URL` (input is hidden and **not** saved to disk or shell history). The script:
1. Captures baseline row counts + `MAX(seq)` from Neon (**read-only**).
2. Saves a binary `pg_dump` backup + SHA-256 checksum to `/var/backups/krikbuzz-live/`.
3. Restores into **local** PostgreSQL 18 (**Neon is never modified or deleted**).
4. Confirms **exact row-count + `MAX(seq)` parity** and `prisma migrate status`.

---

## 7. Start & Verify Public HTTPS / WSS

```bash
sudo systemctl start krikbuzz-live
sudo systemctl status krikbuzz-live --no-pager
sudo journalctl -u krikbuzz-live -n 30 --no-pager
```

Verify externally:
- `https://<HOSTNAME>/api/health` → `200 {"status":"ok"}`
- `https://<HOSTNAME>/` → live Krikbuzz Live stadium UI (`WS LIVE` + `CHAT LIVE`)
- 50-client WSS load test against the deployed `wss://<HOSTNAME>/ws` origin!
