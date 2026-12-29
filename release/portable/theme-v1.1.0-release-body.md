# RayWRT Theme + Tools 1.1.0

Install RayWRT on an existing OpenWrt router without flashing a sysupgrade image.

## Tested device

**ZTE MF269 — OpenWrt 24.10.5**, `qualcommax/ipq807x`, `zte,mf269`.
User confirmed on 2026-10-24 that the theme, Home/Tools pages, Wi-Fi/LTE Internet
and Terminal work. Other models and OpenWrt releases are not verified; this
installer deliberately accepts only this exact board and release.

Google WiFi AC-1304 (Gale), OpenWrt 25.12.5, is the separately tested **firmware**
target. This does not constitute a portable-install test on Gale.

## Included

- Green/dark LuCI theme, desktop sidebar, search and mobile dock.
- Live dashboard, Internet graph and traffic accounting.
- Tools, diagnostics and native OpenWrt administration links.
- Embedded terminal integration with explicit Disconnect and stock ttyd disabled
  after backend installation.
- WireGuard/Iran Direct and existing Passwall integrations; supporting packages
  are separate, not included binaries. Their complete MF269 behavior is unverified.
- Exact device/release guard, dependency/storage checks, file checksums,
  overwritten-file backups and rollback script.

## Installation

1. Download `raywrt-theme-1.1.0-mf269-openwrt-24.10.5.tar.gz` and its `.sha256`.
2. Back up the configuration using LuCI → System → Backup / Flash Firmware.
3. Copy the archive to `/tmp` over SCP. Keep SSH access available.
4. Run as root:

```sh
cd /tmp
tar -xzf raywrt-theme-1.1.0-mf269-openwrt-24.10.5.tar.gz
cd raywrt-portable
sh install.sh
```

Sign out/in and hard-refresh LuCI. No firmware flash or reboot is required.
Existing Wi-Fi, LTE/network, firewall and VPN configuration are preserved;
usage accounting adds runtime counters. Iran Direct is not enabled automatically.

## Limits

- A shell/assets overlay, not an `.ipk` or `.apk`; install is not transactional.
- Automatic Passwall installation remains blocked. Install compatible packages
  separately with valid repository signatures. Never disable signature checks.
- Companion Windows/Android apps still require RayWRT firmware, not theme only.
- Traffic accuracy/offload, MF269 Iran Direct, security and rollback acceptance
  testing are not complete. Accounting assumes standard `br-lan`.
- Terminal over HTTPS LuCI needs additional integration; the current embedded
  backend uses HTTP on LAN. Do not expose the terminal to WAN.
- Existing preview installs cannot be updated in place using this installer.

Full instructions: [English](https://github.com/Heygoodbye/RayWRT/blob/theme-v1.1.0/portable/MF269.md), [فارسی](https://github.com/Heygoodbye/RayWRT/blob/theme-v1.1.0/portable/FA.md).

Archive size: **262,393 bytes**. SHA256:

```text
d50bf847492bdda7b984d28eee9da9c1eb0a17c0dac8a261d52ae1e4d19cacbb
```

---

<div dir="rtl">

## 🇮🇷 تم و ابزارهای RayWRT نسخهٔ ۱.۱.۰

حالا می‌تونی تم و ابزارهای RayWRT رو روی OpenWrt نصب کنی، بدون فلش فریمور.

**روی ZTE MF269 با OpenWrt 24.10.5 تست کاربری شده:** تم، صفحهٔ اصلی، Tools،
اینترنت وای‌فای/LTE و ترمینال طبق تأیید کاربر کار می‌کنن. نصب روی مدل‌ها و
نسخه‌های دیگه هنوز تأیید نشده و نصب‌کننده هم فقط همین مدل و نسخه رو قبول می‌کنه.

### نصب

فایل آرشیو و چک‌سام رو از همین ریلیز دانلود کن. اول از تنظیمات روتر بکاپ بگیر،
فایل رو با SCP داخل `/tmp` بریز و دستورهای بخش انگلیسی بالا رو از SSH اجرا کن.
بعد از نصب، از LuCI خارج شو، دوباره وارد شو و صفحه رو کامل رفرش کن.

نیازی به فلش یا ریبوت نیست؛ تنظیمات فعلی شبکه، LTE، وای‌فای و VPN حفظ می‌شن.
مسیریابی مستقیم ایران خودکار روشن نمی‌شه.

### محدودیت‌ها

نصب خودکار Passwall فعلاً غیرفعاله؛ بسته‌های سازگار باید جدا نصب بشن.
اپ‌های ویندوز/اندروید هنوز نصب فقط تم رو قبول نمی‌کنن. دقت آمار مصرف،
مسیریابی ایران روی MF269 و تست کامل امنیت و برگشت از نصب هنوز تأیید نهایی نشده.
برای نصب روی MF269 از فایل sysupgrade مربوط به Gale استفاده نکن.

[راهنمای کامل فارسی](https://github.com/Heygoodbye/RayWRT/blob/theme-v1.1.0/portable/FA.md)

</div>
