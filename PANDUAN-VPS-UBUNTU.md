# Panduan Instalasi dan Konfigurasi di VPS Ubuntu 26.04 LTS

Panduan langkah demi langkah untuk memasang **shop.fonehaus.tl** di satu VPS Ubuntu 26.04 LTS ("Resolute Raccoon"): dari server kosong
sampai toko yang berjalan dengan HTTPS, backup, dan pemeliharaan rutin. Untuk ringkasan teknis dan daftar periksa go-live dalam bahasa
Inggris, lihat juga [DEPLOYMENT.md](DEPLOYMENT.md).

> **Cara membaca panduan ini.** Perintah ditulis untuk dijalankan di terminal server lewat SSH. Ganti `shop.fonehaus.tl` dengan domain Anda
> dan `deploy` dengan nama pengguna yang Anda pilih. Jangan menempelkan password atau kunci rahasia ke tempat umum (chat, tiket, repositori).

## Daftar isi

1. [Gambaran arsitektur](#1-gambaran-arsitektur)
2. [Yang perlu disiapkan](#2-yang-perlu-disiapkan)
3. [Mengarahkan domain (DNS)](#3-mengarahkan-domain-dns)
4. [Login pertama dan pengamanan server](#4-login-pertama-dan-pengamanan-server)
5. [Memasang Docker](#5-memasang-docker)
6. [Mengambil kode](#6-mengambil-kode)
7. [Konfigurasi `.env`](#7-konfigurasi-env)
8. [Menjalankan toko untuk pertama kali](#8-menjalankan-toko-untuk-pertama-kali)
9. [Konfigurasi toko di backoffice](#9-konfigurasi-toko-di-backoffice)
10. [Pengujian sebelum dibuka ke publik](#10-pengujian-sebelum-dibuka-ke-publik)
11. [Operasional harian](#11-operasional-harian)
12. [Backup dan pemulihan](#12-backup-dan-pemulihan)
13. [Keamanan tambahan](#13-keamanan-tambahan)
14. [Pemecahan masalah](#14-pemecahan-masalah)
15. [Daftar periksa go-live](#15-daftar-periksa-go-live)
16. [Situs demo dari katalog produksi](#16-situs-demo-dari-katalog-produksi)
17. [Referensi](#17-referensi)

---

## 1. Gambaran arsitektur

```
Internet ──443──► nginx ──┬─► web  (Next.js: toko + /admin)        ┐
                          ├─► api  (NestJS, /api/*)                 ├─ jaringan "frontend"
                          └─► /uploads/* dari disk (hanya folder public)
api ──► postgres, redis   (jaringan "backend", tidak pernah dibuka ke luar)
certbot ── memperbarui sertifikat Let's Encrypt otomatis
```

| Layanan | Fungsi |
| --- | --- |
| `postgres` | Database PostgreSQL 16 (data di volume `pgdata`) |
| `redis` | Cache, rate limit, token sekali pakai (volume `redisdata`) |
| `migrate` | Tugas sekali jalan: menerapkan migrasi database lalu selesai |
| `api` | Backend NestJS (port internal 4000) |
| `web` | Next.js: toko dan backoffice (port internal 3000) |
| `nginx` | Pintu masuk tunggal: TLS, batas laju, file unggahan |
| `certbot` | Memperbarui sertifikat dua kali sehari (hanya bertindak bila hampir kedaluwarsa) |

Hanya nginx yang membuka port (80 dan 443). Browser hanya berbicara dengan satu alamat (`https://shop.fonehaus.tl`), jadi tidak ada
masalah CORS dan cookie sesi bersifat first-party.

## 2. Yang perlu disiapkan

**Server (VPS)**

- Ubuntu **26.04 LTS** 64-bit (dirilis April 2026, dukungan standar sampai April 2031).
- Minimal **2 vCPU, 4 GB RAM, 40 GB SSD**. Proses *build* image web memakai sampai ±3 GB memori; jika RAM Anda lebih kecil, tambahkan swap
  (langkah 4.8) atau bangun image di komputer lain.
- Alamat IPv4 publik (IPv6 opsional) dan akses `root` atau pengguna ber-`sudo`.

**Di luar server**

- Domain yang bisa Anda atur DNS-nya (contoh: `shop.fonehaus.tl`).
- Layanan e-mail **SMTP** (Brevo, Mailgun, Amazon SES, Zoho, atau SMTP kantor). **Wajib**: pelanggan baru harus mengonfirmasi alamat e-mail,
  jadi tanpa SMTP yang berfungsi tidak ada yang bisa mendaftar.
- Akun **PayPal Business** (client ID, client secret, webhook) bila memakai PayPal; nomor rekening bank dan nomor merchant T-Pay / Mosan
  (beserta gambar QR) untuk metode manual.
- Repositori kode: <https://github.com/zovoranexia/fonehaus-olshop>.
- Tempat penyimpanan backup **di luar server** (bucket S3/Backblaze, server lain, atau drive kantor).

## 3. Mengarahkan domain (DNS)

Buat rekaman DNS di penyedia domain Anda:

| Jenis | Nama | Nilai |
| --- | --- | --- |
| `A` | `shop` (atau `shop.fonehaus.tl`) | IPv4 VPS |
| `AAAA` | `shop` | IPv6 VPS (jika ada) |

Periksa setelah beberapa menit (dari komputer Anda):

```bash
dig +short shop.fonehaus.tl        # harus menampilkan IP VPS
```

Jangan lanjut ke langkah 8 sebelum DNS benar: Let's Encrypt harus bisa menjangkau server Anda lewat domain itu.

## 4. Login pertama dan pengamanan server

### 4.1 Masuk dan perbarui sistem

```bash
ssh root@IP_VPS
apt update && apt full-upgrade -y
reboot            # bila kernel diperbarui; masuk lagi setelah ±1 menit
```

### 4.2 Buat pengguna non-root

```bash
adduser deploy                    # isi password yang kuat
usermod -aG sudo deploy
```

> Ubuntu 26.04 memakai **sudo-rs** (implementasi Rust) sebagai `sudo` bawaan. Perintah `sudo` dan `visudo` dipakai seperti biasa.

### 4.3 Pasang kunci SSH

Di **komputer Anda** (bukan server):

```bash
ssh-keygen -t ed25519 -C "deploy@fonehaus"          # tekan Enter, beri passphrase
ssh-copy-id deploy@IP_VPS
```

Uji dari terminal baru: `ssh deploy@IP_VPS` harus masuk tanpa menanyakan password server.

### 4.4 Matikan login root dan login dengan password

Hanya setelah langkah 4.3 berhasil:

```bash
sudo tee /etc/ssh/sshd_config.d/99-hardening.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sudo sshd -t && sudo systemctl restart ssh
```

**Jangan tutup sesi SSH yang sedang terbuka** sebelum Anda memastikan sesi baru (`ssh deploy@IP_VPS`) tetap bisa masuk.

### 4.5 Zona waktu dan nama host

```bash
sudo timedatectl set-timezone Asia/Dili
sudo hostnamectl set-hostname fonehaus-shop
timedatectl                     # pastikan "NTP service: active"
```

(Database menyimpan waktu dalam UTC; aplikasi menampilkannya dalam waktu Dili.)

### 4.6 Firewall (UFW)

```bash
sudo apt install -y ufw
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

> Docker memasang aturan iptables sendiri dan **melewati UFW** untuk port yang dipublikasikan kontainer. Karena itu compose hanya membuka
> port nginx, dan semua yang lain diikat ke `127.0.0.1`. Jangan menambahkan `ports:` baru ke layanan lain tanpa memikirkan hal ini.

### 4.7 Pembaruan keamanan otomatis dan fail2ban

```bash
sudo apt install -y unattended-upgrades fail2ban
sudo dpkg-reconfigure -plow unattended-upgrades          # pilih "Yes"
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

### 4.8 Swap (disarankan untuk RAM ≤ 4 GB)

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf && sudo sysctl --system
free -h
```

## 5. Memasang Docker

Gunakan repositori resmi Docker (Docker Engine mendukung Ubuntu 26.04 "resolute"). Skrip `get.docker.com` hanya untuk uji coba, bukan produksi.

```bash
# 1. Hapus paket tidak resmi yang bisa bentrok
sudo apt remove -y $(dpkg --get-selections docker.io docker-compose docker-compose-v2 docker-doc podman-docker containerd runc 2>/dev/null | cut -f1) || true

# 2. Kunci dan repositori Docker
sudo apt update
sudo apt install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc
EOF

# 3. Pasang
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 4. Izinkan pengguna deploy memakai docker tanpa sudo (keluar-masuk SSH lagi setelahnya)
sudo usermod -aG docker deploy
```

Setelah masuk SSH ulang, periksa:

```bash
docker --version
docker compose version
docker run --rm hello-world
sudo systemctl is-enabled docker            # "enabled": otomatis menyala saat boot
```

> Anggota grup `docker` setara dengan root di server ini. Hanya beri akses kepada orang yang memang mengelola server.

## 6. Mengambil kode

```bash
sudo mkdir -p /opt/fonehaus-shop && sudo chown deploy:deploy /opt/fonehaus-shop
git clone https://github.com/zovoranexia/fonehaus-olshop.git /opt/fonehaus-shop
cd /opt/fonehaus-shop
git log --oneline | head -3
ls -l infra/scripts/                    # skrip harus berawalan -rwxr-xr-x
```

Bila skrip menampilkan `Permission denied` saat dijalankan (bit eksekusi hilang), perbaiki dengan `chmod +x infra/scripts/*.sh`, atau jalankan lewat `bash infra/scripts/nama-skrip.sh`.

Jika repositori **privat**, buat *deploy key* khusus baca: `ssh-keygen -t ed25519 -f ~/.ssh/fonehaus_deploy -N ""`, tambahkan isi `fonehaus_deploy.pub`
di GitHub → Settings → Deploy keys, lalu klon dengan `git clone git@github.com:zovoranexia/fonehaus-olshop.git`
(atur `~/.ssh/config` agar host `github.com` memakai kunci tersebut).

## 7. Konfigurasi `.env`

```bash
cd /opt/fonehaus-shop
cp .env.example .env
chmod 600 .env
./infra/scripts/generate-secrets.sh        # mencetak nilai acak; salin ke .env secara manual
nano .env
```

`generate-secrets.sh` hanya mencetak ke layar (tidak menulis file). Salin nilainya ke `.env` dan simpan salinan `.env` di **password manager**.

### 7.1 Variabel yang wajib diubah

| Variabel | Nilai produksi |
| --- | --- |
| `POSTGRES_PASSWORD` | acak (dari skrip) |
| `REDIS_PASSWORD` | acak (dari skrip) |
| `JWT_ACCESS_SECRET` | acak, ≥ 32 karakter |
| `JWT_REFRESH_SECRET` | acak, **berbeda** dari access |
| `PAYMENT_SECRETS_KEY` | 32 byte base64 (dari skrip). **Cadangkan!** Tanpa kunci ini kredensial gateway di database tidak bisa dibaca lagi |
| `SHOP_DOMAIN` | `shop.fonehaus.tl` |
| `LETSENCRYPT_EMAIL` | alamat e-mail yang benar-benar dibaca (pemberitahuan kedaluwarsa) |
| `WEB_URL` | `https://shop.fonehaus.tl` (**wajib**; dipakai untuk tautan di e-mail) |
| `CORS_ORIGINS` | `https://shop.fonehaus.tl` |
| `NEXT_PUBLIC_SITE_URL` | `https://shop.fonehaus.tl` (dibakukan ke image web saat *build*) |
| `COOKIE_DOMAIN` | **kosongkan** |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | dari penyedia e-mail Anda (587 = STARTTLS, 465 = TLS langsung) |
| `SEED_ADMIN_EMAIL` | e-mail Super Admin pertama |
| `SEED_ADMIN_PASSWORD` | minimal 12 karakter, atau kosongkan agar dibuat acak dan dicetak sekali |

API **menolak start** di produksi bila rahasia masih bernilai contoh, kosong, atau `WEB_URL` tidak diisi, dan pesan galatnya menyebut variabelnya.

### 7.2 Variabel yang biasanya dibiarkan

| Variabel | Catatan |
| --- | --- |
| `HTTP_PORT` / `HTTPS_PORT` | `80` / `443`; ubah hanya bila bentrok |
| `REQUIRE_EMAIL_VERIFICATION` | `true` (bawaan). `false` = akun langsung aktif tanpa konfirmasi e-mail |
| `SEED_SAMPLE_DATA_PROD` | `false`. Jangan `true` di produksi (membuat produk contoh) |
| `UPLOAD_MAX_MB` | 8 |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MINUTES` | 5 percobaan, kunci 15 menit |
| `APP_VERSION` | tag image; ubah saat deploy agar versi lama tetap ada untuk *rollback* |
| `PAYPAL_*` | cadangan; sumber utama adalah Backoffice → Metode pembayaran |

### 7.3 Contoh `.env` produksi (nilai rahasia diganti milik Anda)

```dotenv
POSTGRES_USER=fonehaus
POSTGRES_PASSWORD=<acak>
POSTGRES_DB=fonehaus_shop
REDIS_PASSWORD=<acak>

JWT_ACCESS_SECRET=<acak>
JWT_REFRESH_SECRET=<acak lain>
PAYMENT_SECRETS_KEY=<base64 32 byte>

SHOP_DOMAIN=shop.fonehaus.tl
LETSENCRYPT_EMAIL=admin@fonehaus.tl
WEB_URL=https://shop.fonehaus.tl
CORS_ORIGINS=https://shop.fonehaus.tl
NEXT_PUBLIC_SITE_URL=https://shop.fonehaus.tl
COOKIE_DOMAIN=

SMTP_HOST=smtp.contoh.com
SMTP_PORT=587
SMTP_USER=apikey-atau-username
SMTP_PASSWORD=<password-smtp>
SMTP_FROM="FoneHaus <no-reply@fonehaus.tl>"

SEED_ADMIN_EMAIL=owner@fonehaus.tl
SEED_ADMIN_PASSWORD=
SEED_SAMPLE_DATA_PROD=false
APP_VERSION=2026-12-01
```

Baris lain di `.env.example` (URL `localhost`, `NODE_ENV=development`) boleh dibiarkan: compose menimpa `NODE_ENV=production` untuk kontainer dan membuat
URL database/Redis sendiri.

### 7.4 SPF, DKIM, DMARC (agar e-mail tidak masuk spam)

Di DNS domain pengirim (`fonehaus.tl`), tambahkan rekaman yang diberikan penyedia SMTP Anda (SPF `TXT`, DKIM `TXT`/`CNAME`) dan satu DMARC:

```
_dmarc.fonehaus.tl.  TXT  "v=DMARC1; p=none; rua=mailto:dmarc@fonehaus.tl"
```

Naikkan `p=none` menjadi `quarantine` setelah beberapa minggu tanpa masalah.

## 8. Menjalankan toko untuk pertama kali

Semua perintah dari `/opt/fonehaus-shop`. Compose memakai *profile* `app` untuk layanan aplikasi; Postgres dan Redis selalu ikut.

### 8.1 Sertifikat HTTPS

Pastikan DNS sudah benar dan port 80/443 terbuka. **Uji dulu dengan server staging** Let's Encrypt (tidak ada batas laju; sertifikatnya belum dipercaya browser):

```bash
STAGING=1 ./infra/scripts/init-letsencrypt.sh
```

Skrip ini: membuat sertifikat sementara → membangun image dan menjalankan seluruh tumpukan → meminta sertifikat dari Let's Encrypt → memuat ulang nginx.
Build pertama memakan **5–15 menit** (mengunduh image dasar, memasang dependensi, membangun Next.js).

Bila berhasil, ulangi untuk sertifikat sungguhan. Berkas sertifikat dimiliki root (certbot berjalan sebagai root), jadi hapus dengan `sudo`:

```bash
sudo rm -rf infra/certbot/conf
./infra/scripts/init-letsencrypt.sh
```

Bila gagal (DNS belum menyebar, port 80 tertutup), skrip mengembalikan sertifikat sementara agar nginx tetap bisa menyala; perbaiki penyebabnya lalu ulangi.

### 8.2 Periksa semua layanan

```bash
docker compose --profile app ps
```

Harapan: `postgres`, `redis`, `api`, `web`, `nginx` berstatus **healthy**; `migrate` berstatus *exited (0)*; `certbot` *running*.

```bash
curl -fsS https://shop.fonehaus.tl/healthz            # {"status":"ok"}
curl -fsS https://shop.fonehaus.tl/api/health         # database dan redis "up"
curl -sI http://shop.fonehaus.tl | head -3            # 301 ke https
curl -sI https://shop.fonehaus.tl | grep -iE 'strict-transport|content-security|x-frame'
```

### 8.3 Mengisi data awal (seed)

Membuat peran, izin, pengaturan, metode pembayaran, zona pengiriman, dan akun Super Admin (tanpa katalog contoh):

```bash
docker compose --profile app run --rm migrate ./node_modules/.bin/prisma db seed
```

Bila `SEED_ADMIN_PASSWORD` dikosongkan, kata sandi acak dicetak **satu kali** di akhir keluaran; catat segera. Seed aman diulang (idempoten).

### 8.4 Masuk ke backoffice

Buka `https://shop.fonehaus.tl/admin/login`, masuk dengan e-mail dan password Super Admin, lalu **ganti password** dari profil. Buat akun staf
sendiri dengan peran terendah yang cukup (langkah 9.7) dan jangan memakai akun Super Admin untuk pekerjaan harian.

## 9. Konfigurasi toko di backoffice

Menu berada di panel kiri `/admin`. Urutan yang disarankan:

### 9.1 Pengaturan toko (Pengaturan → Store settings)

- **Store profile**: nama, domain, tagline (4 bahasa).
- **Contact**: e-mail dukungan, telepon, WhatsApp.
- **Office & pickup**: alamat kantor, kode kota (mis. `TL-DI`), tautan peta, jam buka. Dipakai untuk pengambilan di kantor, slip bayar tunai, dan e-mail.
- **Social links**: kosongkan yang tidak dipakai.
- **Fulfilment**: aktifkan *Delivery* dan/atau *Office pickup*; ambang gratis ongkir bawaan.
- **Tax**: aktifkan hanya bila memang memungut pajak.
- **Orders**: batas waktu pesanan belum dibayar (bawaan 48 jam) dan jendela pengambilan tunai.

### 9.2 Zona pengiriman (Pengaturan → Shipping zones)

Atur tarif, ambang gratis ongkir, estimasi hari, dan status aktif untuk 13 kota/kabupaten Timor-Leste.

### 9.3 Metode pembayaran (Pengaturan → Payment methods)

Setiap metode baru bisa **diaktifkan** setelah daftar "Setup needed" kosong.

| Metode | Isi |
| --- | --- |
| **Bank transfer** | 1–6 rekening (bank, nama, nomor, cabang, SWIFT) dan petunjuk referensi. Mode manual: pelanggan mengunggah bukti, Anda menyetujui di *Payment review*. |
| **T-Pay / Mosan** | Nomor dan nama merchant, **gambar QR**. Mode *Manual* (unggah bukti) atau *API* (konfirmasi otomatis lewat webhook: isi `webhookSecret` dan `apiKey`). |
| **PayPal** | Client ID, brand name; **Client secret** dan **Webhook ID** sebagai rahasia (tulis-saja, terenkripsi). Pilih *Sandbox* untuk uji, *Live* setelah siap. |
| **Cash at office** | Lama penahanan pesanan (jam). |

**Webhook** (alamat publik yang dipanggil penyedia pembayaran):

- PayPal: `https://shop.fonehaus.tl/api/payments/webhooks/paypal` (daftarkan di dashboard developer PayPal, event `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.DECLINED`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.CAPTURE.REVERSED`; simpan Webhook ID di backoffice).
- T-Pay (mode API): `https://shop.fonehaus.tl/api/payments/webhooks/tpay`
- Mosan (mode API): `https://shop.fonehaus.tl/api/payments/webhooks/mosan`

> `PAYMENT_SECRETS_KEY` di `.env` menjamin rahasia ini tersimpan terenkripsi. Bila hilang, Anda harus memasukkan ulang semua kredensial.

### 9.4 Katalog

1. **Kategori** (maks. 3 tingkat; centang "tampil di beranda" untuk grid beranda) dan **Brand**.
2. **Produk**: nama dan deskripsi dalam 4 bahasa (Inggris wajib, lainnya jatuh ke Inggris bila kosong), kategori, varian (SKU, harga, stok), gambar (bintang = gambar utama), spesifikasi, tag, SEO. Status `Draft` menyembunyikan produk; `Active` menampilkannya (perlu minimal satu varian aktif).
3. **Inventory**: penerimaan barang, koreksi stok, dan riwayat perubahan. Setiap perubahan tercatat.

### 9.5 Konten dan promosi

- **Hero slider**: gambar terang/gelap/ponsel, judul (baris terakhir berwarna emas), chip fitur, tombol, lencana diskon, jadwal tayang. Urutan diatur dengan panah.
- **Flash sales**: judul, jadwal (waktu Dili), produk beserta diskon, batas stok, dan batas per pelanggan.
- **Kupon**: kode, jenis diskon, minimum belanja, batas pemakaian, "hanya pesanan pertama".
- **Announcements**: bilah di atas header. **Reviews**: moderasi ulasan. **Newsletter**: daftar dan ekspor pelanggan.

### 9.6 Alur pesanan harian

1. **Payment review**: buka pesanan yang buktinya menunggu → cocokkan jumlah, tanggal, dan rekening dengan mutasi bank → *Approve* atau *Reject* (alasan dikirim ke pelanggan).
2. **Orders**: ubah status (Processing → Shipped/Ready for pickup → Completed), isi kurir dan nomor resi; *Cash received* untuk bayar di kantor; *Cancel* mengembalikan stok.
3. **Reports**: laporan penjualan per hari/bulan dan ekspor CSV (tercatat di audit log).

### 9.7 Peran dan staf

- **Roles & permissions**: peran bawaan (Super Admin, Store Manager, Finance Officer, Inventory Staff, Content Editor, Customer) bisa dilengkapi peran khusus
  lewat matriks izin. Berikan izin sesempit mungkin.
- **Users**: buat akun staf (e-mail, password awal, peran). Mengubah peran mengakhiri sesi orang tersebut.
- **Audit log**: siapa mengubah apa (login, harga, stok, keputusan pembayaran, ekspor).

## 10. Pengujian sebelum dibuka ke publik

1. **E-mail**: daftar akun pelanggan uji → e-mail konfirmasi harus tiba (cek folder spam) → buka tautannya, masukkan password → otomatis masuk.
2. **Setiap metode pembayaran**: buat pesanan uji untuk masing-masing (bank, T-Pay/Mosan, tunai, PayPal sandbox), termasuk satu bukti yang *ditolak* dan satu yang *disetujui*.
3. **Bahasa dan tema**: buka toko dalam en/tet/pt/id, mode gelap dan terang, dan di ponsel.
4. **Keamanan**: `https://` valid tanpa peringatan; `http://` dialihkan; `https://shop.fonehaus.tl/api/docs` menghasilkan 404.
5. **Server**: tes ulang setelah *reboot* (`sudo reboot`): semua layanan harus menyala sendiri (`docker compose --profile app ps`).
6. **Tes otomatis (opsional)**, dari komputer pengembang atau server dengan Node: `SMOKE_API_URL=https://shop.fonehaus.tl/api SMOKE_ADMIN_PASSWORD=... pnpm --filter @fonehaus/api smoke:admin`.
   Suite lain (`smoke`, `smoke:commerce`, `smoke:accounts`) hanya untuk lingkungan pengembangan karena membuat data uji dan membaca kotak surat pengembangan.

Hapus semua pesanan/akun uji dari backoffice sebelum peluncuran, dan matikan `Sandbox` PayPal.

## 11. Operasional harian

Alias yang memudahkan (tambahkan di `~/.bashrc` pengguna `deploy`):

```bash
echo "alias dc='docker compose --profile app'" >> ~/.bashrc && source ~/.bashrc
```

| Kebutuhan | Perintah (dari `/opt/fonehaus-shop`) |
| --- | --- |
| Status | `dc ps` |
| Log langsung | `dc logs -f --tail=100 api web nginx` |
| Log satu layanan | `dc logs --tail=200 api` |
| Restart satu layanan | `dc restart api` |
| Pemakaian sumber daya | `docker stats --no-stream` |
| Ruang disk | `df -h` dan `docker system df` |

### Memperbarui aplikasi

```bash
cd /opt/fonehaus-shop
git pull
./infra/scripts/backup.sh                                   # selalu backup sebelum rilis yang memuat migrasi
APP_VERSION=2026-12-15 docker compose --profile app up -d --build
dc ps && dc logs --tail=50 api
```

Migrasi database berjalan otomatis (layanan `migrate`); API baru menyala setelah migrasi sukses. Contoh `APP_VERSION` memakai tanggal agar image lama tetap tersedia.

### Rollback

```bash
APP_VERSION=2026-12-01 docker compose --profile app up -d          # tanpa --build
```

Migrasi hanya maju. Bila rilis yang gagal memuat migrasi, pulihkan database dari backup sebelum menjalankan versi lama.

### Membersihkan image lama

```bash
docker image prune -f                      # image tanpa tag
docker image ls fonehaus/api fonehaus/web        # hapus tag lama yang tak diperlukan: docker rmi fonehaus/api:2026-11-01
```

### Sertifikat

Diperbarui otomatis oleh `certbot` dan dimuat ulang oleh nginx tiap 6 jam. Periksa kapan kedaluwarsa:

```bash
echo | openssl s_client -connect shop.fonehaus.tl:443 -servername shop.fonehaus.tl 2>/dev/null | openssl x509 -noout -dates
```

### Pemeliharaan otomatis di aplikasi

Setiap jam API menghapus token refresh yang sudah kedaluwarsa dan akun yang tidak pernah mengonfirmasi e-mail > 30 hari tanpa pesanan; setiap menit
pesanan yang tidak dibayar melewati batas waktu dibatalkan dan stoknya dikembalikan. Tidak perlu cron untuk ini.

## 12. Backup dan pemulihan

Backup mencakup **database** dan **folder unggahan** (termasuk bukti pembayaran privat). Simpan juga `.env`.

```bash
./infra/scripts/backup.sh                       # ke ./backups, simpan 14 hari
BACKUP_DIR=/mnt/backup KEEP_DAYS=30 ./infra/scripts/backup.sh
```

### Jadwal harian (cron)

```bash
crontab -e
# tiap hari 02:30
30 2 * * * cd /opt/fonehaus-shop && ./infra/scripts/backup.sh >> backups/backup.log 2>&1
```

### Salin ke luar server (wajib)

Backup di server yang sama tidak menyelamatkan Anda bila server hilang. Contoh dengan `rclone` ke penyimpanan S3/Backblaze/Google Drive:

```bash
sudo apt install -y rclone
rclone config            # ikuti wizard, beri nama remote, mis. "offsite"
```

Lalu tambahkan satu baris ini di `crontab -e` (30 menit setelah backup selesai):

```cron
30 3 * * * rclone copy /opt/fonehaus-shop/backups offsite:fonehaus-backups --max-age 2d >> /opt/fonehaus-shop/backups/rclone.log 2>&1
```

Simpan `.env` (terutama `PAYMENT_SECRETS_KEY`) di password manager, bukan di bucket backup yang sama.

### Memulihkan

```bash
cd /opt/fonehaus-shop
docker compose --profile app stop api web nginx
./infra/scripts/restore.sh backups/db-AAAAMMDD-JJMMDD.dump          # menanyakan nama database sebagai konfirmasi
# file unggahan:
docker run --rm -v fonehaus-shop_uploads:/data -v "$PWD/backups":/b alpine tar xzf /b/uploads-AAAAMMDD-JJMMDD.tgz -C /data
docker compose --profile app up -d
```

**Latihan pemulihan** di server cadangan sebelum peluncuran: backup yang tidak pernah diuji belum bisa dianggap ada.

## 13. Keamanan tambahan

- **Batasi `/admin` ke jaringan kantor** (sangat dianjurkan): di `infra/nginx/templates/shop.conf.template` buka komentar blok `location ^~ /admin`, isi rentang IP kantor
  pada `allow`, lalu `docker compose --profile app up -d --force-recreate nginx`. Jangan lupa ini bila IP kantor berubah.
- **Kunci SSH + passphrase**, tanpa password (langkah 4.4). Pertimbangkan autentikasi dua faktor untuk akses VPS di panel penyedia.
- **Pembaruan keamanan otomatis** aktif (langkah 4.7). Jadwalkan *reboot* berkala untuk pembaruan kernel: `sudo apt install -y needrestart`, dan reboot saat sepi.
- **Snapshot disk** dari penyedia VPS sebagai lapisan tambahan di samping backup aplikasi.
- **Jangan** membuka port Postgres (5432) atau Redis (6379) di firewall; keduanya hanya mendengarkan di `127.0.0.1`.
- **Rotasi rahasia** bila ada yang bocor: ganti `JWT_*` (semua orang akan keluar), `REDIS_PASSWORD`, `POSTGRES_PASSWORD` (ubah juga di database), lalu `up -d`.
  `PAYMENT_SECRETS_KEY` tidak bisa diganti begitu saja: kredensial gateway harus dimasukkan ulang.
- **Pantau**: pasang pengecekan *uptime* eksternal (UptimeRobot/Better Stack) ke `https://shop.fonehaus.tl/api/health`, dan alarm ruang disk > 80%.
- **Log audit**: tinjau berkala menu *Audit log* di backoffice (login gagal, ekspor, perubahan peran).

## 14. Pemecahan masalah

| Gejala | Penyebab umum dan penanganan |
| --- | --- |
| `docker compose ... up` berhenti dengan `Set POSTGRES_PASSWORD in .env` | Variabel wajib kosong. Isi `.env` (langkah 7). |
| `api` terus restart; log menyebut `Invalid environment configuration` | Rahasia masih contoh/kosong atau `WEB_URL` belum diisi. Baca daftar di log: `dc logs --tail=30 api`. |
| `migrate` gagal | Cek `dc logs migrate`. Biasanya Postgres belum sehat atau kata sandi database di `.env` diubah setelah volume dibuat (kata sandi lama tetap di volume `pgdata`). |
| nginx: `cannot load certificate ... No such file` setelah menghapus `infra/certbot/conf` | Kontainer yang sedang berjalan masih memakai folder lama yang sudah dihapus (bind mount). Buat ulang: `docker compose --profile app up -d --force-recreate nginx certbot`. Skrip terbaru melakukannya otomatis. |
| Browser: "tidak aman" / sertifikat salah | Masih memakai sertifikat staging atau sementara. Ulangi 8.1 tanpa `STAGING=1` (`sudo rm -rf infra/certbot/conf` dulu). |
| `init-letsencrypt.sh` gagal di tahap certbot | DNS belum menunjuk ke server, port 80 diblokir (UFW/firewall penyedia), atau batas laju Let's Encrypt. Skrip mengembalikan sertifikat sementara; perbaiki lalu ulangi. |
| 502 Bad Gateway sesaat setelah deploy | Layanan masih menyala (cek `dc ps`). nginx menemukan ulang alamat kontainer otomatis; tunggu hingga `healthy`. |
| Pelanggan tidak menerima e-mail konfirmasi | SMTP salah. Cari `Could not send` di `dc logs api`. Periksa host/port/user, SPF/DKIM, dan folder spam. |
| Pelanggan tidak bisa mendaftar sama sekali | SMTP mati (konfirmasi e-mail wajib). Perbaiki SMTP; darurat: `REQUIRE_EMAIL_VERIFICATION=false` lalu `dc up -d api`. |
| Tidak bisa login admin: "Too many attempts" | Terkunci 15 menit setelah 5 kegagalan, atau batas laju nginx (10 percobaan/menit/IP). Tunggu, atau reset: `SEED_ADMIN_RESET_PASSWORD=true` lalu jalankan seed (8.3). |
| Lupa password admin | Isi `SEED_ADMIN_PASSWORD` baru di `.env`, jalankan seed dengan `SEED_ADMIN_RESET_PASSWORD=true docker compose --profile app run --rm -e SEED_ADMIN_RESET_PASSWORD=true migrate ./node_modules/.bin/prisma db seed`. |
| Gambar produk tidak muncul | Gambar contoh `/seed/*` memang tidak ada di image. Unggah foto lewat backoffice. Periksa juga izin: `dc exec api ls -la /app/uploads/public`. |
| Build gagal "heap out of memory" / proses terbunuh | RAM kurang. Tambahkan swap (4.8) atau bangun di mesin lain. |
| Disk penuh | `docker system df`, `docker image prune -a` (hati-hati dengan tag rollback), hapus backup lama, periksa `/var/lib/docker/containers/*` (log dirotasi 10 MB × 5 per layanan). |
| Pembayaran PayPal tidak mengonfirmasi otomatis | Webhook belum didaftarkan atau Webhook ID salah. Cek `dc logs api | grep -i webhook` dan dashboard PayPal → Webhooks → Recent events. |
| Waktu di aplikasi terasa meleset | Server harus memakai NTP (`timedatectl`). Waktu ditampilkan dalam Asia/Dili; database menyimpan UTC. |
| Ingin melihat apa yang dilihat nginx | `dc logs nginx` (log akses menyertakan alamat klien asli dan waktu respons). |

## 15. Daftar periksa go-live

- [ ] DNS menunjuk ke server; HTTPS valid; `http://` dialihkan ke `https://`
- [ ] `dc ps` semua sehat; `/api/health` menunjukkan database dan redis `up`
- [ ] Login root dan password SSH dimatikan; UFW aktif (hanya 22, 80, 443); fail2ban berjalan
- [ ] Password Super Admin diganti; tidak ada data/akun contoh; staf memakai peran sempit
- [ ] Setiap metode pembayaran terisi data asli dan sudah diuji end-to-end (termasuk bukti ditolak dan disetujui)
- [ ] PayPal dalam mode **Live** dengan client ID, secret, dan webhook live; satu pembayaran kecil dan satu pengembalian dana diuji
- [ ] E-mail konfirmasi dan konfirmasi pesanan sampai ke kotak masuk (bukan spam); SPF/DKIM/DMARC terpasang
- [ ] Teks Tetun, Portugis, dan Indonesia ditinjau penutur asli; foto produk dan hero asli terpasang
- [ ] Pengaturan toko: kontak, alamat dan jam kantor, ongkir per zona, pajak
- [ ] Backup terjadwal, tersalin ke luar server, dan pemulihan sudah dilatih; `.env` tersimpan di password manager
- [ ] Pengecekan uptime eksternal dan alarm disk aktif
- [ ] Halaman syarat, privasi, dan pengembalian barang sudah ditulis (tautan footer menuju halaman Support)
- [ ] `/admin` dibatasi ke jaringan kantor bila memungkinkan

## 16. Situs demo dari katalog produksi

Untuk memasang situs demo (mis. `demo.fonehaus.tl`) dengan produk dan kategori asli ada tiga cara, tergantung dari mana katalog diambil (lihat pilihan di bawah).

Dua skrip salin-katalog (16.1–16.5) dipakai bila sumbernya adalah instalasi aplikasi baru ini, misalnya setelah `shop.fonehaus.tl` beralih ke aplikasi baru. Skrip ekspor **hanya membaca** database dan hanya mengeluarkan katalog.

| Ikut disalin | Tidak pernah disalin |
| --- | --- |
| Kategori, brand, produk (status Active), varian, gambar produk beserta file fotonya | Pelanggan, pesanan, bukti pembayaran, ulasan, wishlist, keranjang, kupon, log audit, daftar newsletter |
| Opsional: hero slider, pengumuman, flash sale (`WITH_CONTENT=1`) | Pengaturan toko, metode pembayaran (rahasianya terenkripsi dengan kunci server produksi), akun staf |

Yang **dibersihkan** dari salinan: harga modal tiap varian (`costPrice`), stok yang tertahan, serta angka dari pesanan dan ulasan (rating, jumlah terjual, jumlah tayang, terjual per flash sale). Baris yang sudah dihapus (soft delete) dilewati.
Hanya file foto yang benar-benar dipakai oleh baris yang diekspor yang ikut dikemas.

**Pilih cara menurut sumbernya.**

- **Sumber = instalasi baru (aplikasi ini) di server lain**, dengan akses SSH ke keduanya: arsip (16.1–16.5), hasilnya persis sama.
- **Sumber = instalasi baru tanpa akses SSH**: unduh lewat API publik, [16.7](#167-alternatif-unduh-langsung-dari-instalasi-baru).

### 16.1 Siapkan server demo

Demo adalah **instalasi terpisah**: ikuti bagian 4–9 untuk server demo, dengan `.env` sendiri (rahasia baru, `SHOP_DOMAIN=demo.fonehaus.tl`, `WEB_URL=https://demo.fonehaus.tl`, `CORS_ORIGINS`, `NEXT_PUBLIC_SITE_URL`).
**Jangan** menyalin `.env` produksi. Jalankan seed dengan `SEED_SAMPLE_DATA_PROD=false` (langkah 8.3). Versi kode di kedua server harus sama: arsip menyimpan versi skema database dan impor menolak jika berbeda.

### 16.2 Ekspor di server produksi

```bash
cd /opt/fonehaus-shop
git pull                                       # pastikan skrip terbaru ada
./infra/scripts/export-catalog.sh              # hasil: backups/catalog-AAAAMMDD-JJMMDD.tgz
```

Opsi: `WITH_CONTENT=1` (tambah hero, pengumuman, flash sale), `ALL_STATUSES=1` (termasuk produk Draft dan Archived).
Skrip mencetak jumlah baris per tabel dan jumlah file foto. Foto dengan alamat luar (`https://...`) atau gambar contoh bawaan (`/seed/...`) tidak disalin karena bukan file di server ini.

### 16.3 Pindahkan arsip ke server demo

Dari komputer Anda (atau langsung antar server bila SSH antar server sudah diatur):

```bash
scp deploy@shop.fonehaus.tl:/opt/fonehaus-shop/backups/catalog-*.tgz .
scp catalog-*.tgz deploy@demo.fonehaus.tl:/opt/fonehaus-shop/backups/
```

### 16.4 Impor di server demo

```bash
cd /opt/fonehaus-shop
./infra/scripts/import-catalog.sh backups/catalog-AAAAMMDD-JJMMDD.tgz
docker compose --profile app restart api web          # agar katalog baru langsung tampil
```

Semuanya berjalan dalam **satu transaksi**: bila ada galat, database demo tidak berubah. Skrip menolak jalan bila:

- database demo **sudah punya pesanan** (katalog diganti, sehingga pesanan akan kehilangan produknya). `FORCE=1` menimpa pengamanan ini;
- versi skema berbeda dengan server asal (deploy kode yang sama dulu).

Impor boleh diulang kapan saja untuk menyegarkan demo dengan katalog produksi terbaru. Setelah itu skrip menampilkan jumlah baris tiap tabel dan memulihkan file foto ke volume unggahan.
Hapus berkas arsip dari kedua server bila sudah tidak dibutuhkan (isinya katalog dan foto produk).

### 16.5 Mengamankan situs demo

- Aktifkan hanya metode pembayaran uji: PayPal **Sandbox**, rekening bank palsu, tanpa QR T-Pay/Mosan asli. Jangan memasukkan kredensial produksi.
- SMTP: pakai layanan uji, atau `REQUIRE_EMAIL_VERIFICATION=false` agar pendaftaran demo tidak butuh e-mail (lalu `docker compose --profile app up -d api`).
- Beri tahu pengunjung bahwa ini demo: buat **Announcement** "DEMO — pesanan tidak diproses" di backoffice.
- Cegah mesin pencari mengindeks demo: di `infra/nginx/templates/shop.conf.template` (hanya di server demo) tambahkan di blok `server` HTTPS
  `add_header X-Robots-Tag "noindex, nofollow" always;`, lalu `docker compose --profile app up -d --force-recreate nginx`.
  Untuk membatasi akses, tambahkan juga autentikasi dasar (`htpasswd`) atau batasan IP.
- Ganti password Super Admin demo dan jangan memakai password yang sama dengan produksi.

### 16.7 Alternatif: unduh langsung dari instalasi baru

`infra/scripts/clone-catalog.mjs` bekerja hanya untuk situs yang menjalankan **aplikasi ini**. Ia membaca **apa yang bisa dilihat pengunjung** di situs sumber (kategori, brand, produk dengan varian, spesifikasi, tag, SEO, dan foto, dalam empat bahasa)
lalu membuatnya di situs demo lewat API admin demo. Tidak perlu akses database atau SSH ke produksi, dan hanya permintaan baca biasa yang dikirim ke produksi (pelan-pelan, ±4 permintaan per detik).
Bisa dijalankan dari server demo, komputer Anda, atau mana saja yang bisa menjangkau kedua situs. Perlu Node 20+; bila di server hanya ada Docker, pakai image Node seperti di bawah.

**Prasyarat:** situs demo sudah berjalan (bagian 8) dengan akun staf yang boleh membuat produk (mis. Super Admin), dan alamatnya memakai `https://`.

```bash
cd /opt/fonehaus-shop && git pull
read -rsp "Password admin demo: " TARGET_PASSWORD; echo        # diketik tanpa tampil di layar dan tidak masuk riwayat shell
export SOURCE_URL=https://shop.fonehaus.tl
export TARGET_URL=https://demo.fonehaus.tl
export TARGET_EMAIL=owner@fonehaus.tl TARGET_PASSWORD

# 1) Uji kering: hanya membaca sumber dan melaporkan jumlahnya, tidak menulis apa pun
docker run --rm -e DRY_RUN=1 -e SOURCE_URL -v "$PWD/infra/scripts:/s:ro" node:22-alpine node /s/clone-catalog.mjs

# 2) Salin sungguhan
docker run --rm -e SOURCE_URL -e TARGET_URL -e TARGET_EMAIL -e TARGET_PASSWORD -v "$PWD/infra/scripts:/s:ro" node:22-alpine node /s/clone-catalog.mjs
```

Dengan Node langsung (tanpa Docker): `node infra/scripts/clone-catalog.mjs` dengan variabel yang sama. Hasilnya ringkasan jumlah yang dibuat, dan daftar masalah per item bila ada (kode keluar 2).

**Perbedaan dengan cara A**

| | Cara A (arsip) | Cara B (unduh langsung) |
| --- | --- | --- |
| Akses yang dibutuhkan | SSH ke kedua server | hanya akun admin demo |
| Stok | angka asli | semua varian yang tersedia diberi `DEMO_STOCK` (bawaan 25), yang habis tetap 0; angka asli tidak publik |
| Harga | persis | harga reguler; diskon flash sale yang sedang berjalan dikembalikan ke harga normal |
| Hero, pengumuman, flash sale | opsional | tidak ikut (buat manual di demo) |
| Foto | semua file yang dipakai | file di `/uploads` diunduh dan diunggah ulang; alamat `https://` ditautkan; gambar contoh `/seed/` dilewati |
| Isi demo yang sudah ada | diganti | **ditambah**: yang slug-nya sudah ada dilewati, jadi aman diulang tetapi tidak memperbarui item lama |

Opsi: `DEMO_STOCK=50`, `READ_DELAY_MS=500` (lebih pelan ke situs sumber bila ada pembatas laju), `WRITE_DELAY_MS`. Skrip menolak jika sumber dan tujuan situs yang sama, atau tujuan tidak memakai `https://`
(password admin dikirim ke tujuan). Harga modal, barcode, berat, rating, penjualan, dan data pelanggan tidak pernah terbaca karena memang tidak ada di API publik.

## 17. Referensi

- [Docker Engine di Ubuntu (dokumentasi resmi)](https://docs.docker.com/engine/install/ubuntu/): Ubuntu 26.04 "resolute" termasuk versi yang didukung.
- [Docker dan firewall (UFW)](https://docs.docker.com/engine/network/packet-filtering-firewalls/): port kontainer melewati UFW.
- [Catatan rilis Ubuntu 26.04 LTS](https://documentation.ubuntu.com/release-notes/26.04/): sudo-rs sebagai `sudo` bawaan, OpenSSH 10.x, dukungan sampai 2031.
- [Let's Encrypt: batas laju](https://letsencrypt.org/docs/rate-limits/) dan [dokumentasi certbot](https://eff-certbot.readthedocs.io/).
- Di repositori: [DEPLOYMENT.md](DEPLOYMENT.md) (ringkasan teknis), `docker-compose.yml`, `infra/nginx/`, `infra/scripts/`, `.env.example`.
