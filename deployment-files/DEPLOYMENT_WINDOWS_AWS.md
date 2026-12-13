# erasmusa — AWS Windows Server Kurulum Rehberi (Yalnızca Standart HTTPS 443 / HTTP 80)

Bu klasör (`deployment-files`), ana geliştirme ortamına hiç dokunmadan AWS Windows Server üzerinde canlı ortamı ayağa kaldırmak için hazırlanmış izole dağıtım paketidir.

---

## Mimari Özet
- **`https://api.erasmusa.com` (Port 443):** Caddy otomatik Let's Encrypt SSL ile karşılar ve içeride `127.0.0.1:4000` adresindeki PM2 API sürecine yönlendirir.
- **`https://web.erasmusa.com` (Port 443):** Caddy otomatik SSL ile `C:\erasmusa\admin\dist` içindeki statik Admin SPA dosyalarını sunar.
- **Ham EC2 Public IP (`http://<EC2_IP>` Port 80):** DNS henüz yönlenmeden test etmek için `/api/*`, `/static/*` ve `/health` isteklerini API'ye, diğer tüm yolları Admin paneline yönlendirir.
- **Güvenlik:** Dışarıya sadece `80` ve `443` portları açılır; `3000` ve `4000` portları kesinlikle dışarıya açılmaz.

---

## 1. AWS Windows Server'a Kurulacak Araçlar
Sunucuya RDP ile bağlanıp Yönetici PowerShell üzerinden şunları kurun:

1. **Node.js 22 LTS** (`>=22.14 <23`):
   ```powershell
   winget install OpenJS.NodeJS.LTS
   corepack enable
   corepack prepare pnpm@10.24.0 --activate
   ```
2. **PM2 ve Windows Başlangıç Servisi:**
   ```powershell
   npm install -g pm2 pm2-windows-startup
   pm2-startup install
   ```
3. **Caddy Web Server (Otomatik HTTPS 443):**
   - `https://caddyserver.com/download` adresinden Windows amd64 (`caddy.exe`) dosyasını indirip `C:\caddy\caddy.exe` konumuna koyun ve `C:\caddy` klasörünü sistem `PATH` ortam değişkenine ekleyin.
   - Caddy'yi Windows Servisi (NSSM veya `sc.exe`) olarak ekleyin:
     ```powershell
     sc.exe create Caddy binPath= "C:\caddy\caddy.exe run --config C:\erasmusa\caddy\Caddyfile" start= auto
     ```

---

## 2. Dağıtım Klasörünü Kopyalama
Bu `deployment-files` klasörünün içeriğini sunucuda **`C:\erasmusa\`** altına kopyalayın. Hedef yapı şöyle görünmelidir:
- `C:\erasmusa\api\`
- `C:\erasmusa\admin\dist\`
- `C:\erasmusa\database\schema.sql`
- `C:\erasmusa\caddy\Caddyfile`
- `C:\erasmusa\pm2\ecosystem.config.cjs`
- `C:\erasmusa\scripts\setup-windows-server.ps1`

---

## 3. AWS EC2 Security Group & DNS Ayarları
1. **EC2 Security Group (Inbound Rules):**
   - `HTTP (TCP 80)` → `0.0.0.0/0` (Let's Encrypt doğrulaması ve HTTPS yönlendirmesi için)
   - `HTTPS (TCP 443)` → `0.0.0.0/0`
   - `RDP (TCP 3389)` → Yalnızca kendi IP'niz
   - `3000` veya `4000` portları için kural **eklemeyin**.
2. **DNS Kayıtları:**
   - `api.erasmusa.com` → `A` kaydı → EC2 Public IP
   - `web.erasmusa.com` → `A` kaydı → EC2 Public IP

---

## 4. AWS RDS Veritabanı ve `.env` Hazırlığı
1. İlk kurulumda PostgreSQL 16 RDS veritabanına `C:\erasmusa\database\schema.sql` şemasını uygulayın (`psql` ile `sslmode=require`).
2. `C:\erasmusa\api\apps\api\.env.production.example` dosyasını `C:\erasmusa\api\apps\api\.env` olarak kopyalayıp gerçek RDS şifresi, `JWT_ACCESS_SECRET`, `PHONE_ENCRYPTION_KEY_BASE64`, SMTP ve `PEXELS_API_KEY` değerlerini doldurun.
3. AWS RDS `global-bundle.pem` sertifikasını `C:\erasmusa\api\apps\api\certs\global-bundle.pem` yoluna koyun.
4. `MASTER_TEST_LA_ENABLED=false` olduğundan emin olun.

---

## 5. Sunucu Kurulum Script'ini ve Servisleri Başlatma
Yönetici PowerShell'de çalıştırın:
```powershell
Set-ExecutionPolicy -Scope Process Bypass
C:\erasmusa\scripts\setup-windows-server.ps1
sc.exe start Caddy
```

Doğrulama:
```powershell
curl.exe -fsS https://api.erasmusa.com/health
```
Beklenen çıktı: `{"status":"ok","database":"connected",...}`

---

## 6. Production Android APK Build (Yerel Geliştirme PC'sinden)
Production Android APK veya EAS build alırken `C:\erasmus-buddy\deployment-files\mobile-prod.env.example` içindeki değerleri kullanın:
```env
EXPO_PUBLIC_APP_ENV=prod
EXPO_PUBLIC_API_URL=https://api.erasmusa.com
```
Örnek:
```powershell
cd C:\erasmus-buddy\apps\mobile
$env:EXPO_PUBLIC_APP_ENV='prod'
$env:EXPO_PUBLIC_API_URL='https://api.erasmusa.com'
eas build --platform android --profile production
```
