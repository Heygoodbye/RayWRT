# RayWRT theme and tools

[فارسی](#فارسی)

Installs RayWRT on an existing OpenWrt, on any router model. Nothing is flashed, and your network, Wi-Fi, DNS and firewall settings are not changed.

**Needs:** OpenWrt 23.05 or newer with LuCI and firewall4, and about 4 MB of free space. Routers with 8 MB flash are usually too small.

1. Save a backup: LuCI → System → Backup / Flash Firmware.
2. Copy `raywrt-theme-1.3.1.tar.gz` to `/tmp` on the router.
3. Run over SSH:

```sh
cd /tmp && tar xzf raywrt-theme-1.3.1.tar.gz && sh raywrt-theme/install.sh
```

Sign in to LuCI again and press Ctrl+F5.

**Remove:** `sh /root/raywrt-theme-backup/install.sh uninstall`. The files that were there before are put back.

- If the installer sees that the login page is broken, it puts the old files back by itself.
- WireGuard, OpenVPN, AmneziaWG, Passwall and the terminal need their own packages. The RayWRT Tools page shows what is missing.
- After a sysupgrade, install the theme again.
- Already have the RayWRT firmware or panel on Google WiFi (Gale)? Use `raywrt-glass.tar.gz` instead.

## فارسی

<div dir="rtl">

RayWRT را روی OpenWrt فعلی هر مدل روتری نصب می‌کند. چیزی فلش نمی‌شود و تنظیمات شبکه، وای‌فای، DNS و فایروال تغییر نمی‌کند.

**لازم دارد:** OpenWrt نسخهٔ 23.05 یا جدیدتر با LuCI و firewall4، و حدود ۴ مگابایت فضای خالی. روترهای با فلش ۸ مگابایت معمولاً جا ندارند.

۱. از LuCI بخش System → Backup / Flash Firmware بکاپ بگیر.

۲. فایل `raywrt-theme-1.3.1.tar.gz` را در `/tmp` روتر بگذار.

۳. دستور بالا را در SSH اجرا کن، دوباره وارد LuCI شو و Ctrl+F5 بزن.

**حذف:** `sh /root/raywrt-theme-backup/install.sh uninstall`؛ فایل‌های قبلی برمی‌گردند.

- اگر نصب‌کننده ببیند صفحهٔ ورود خراب شده، خودش فایل‌های قبلی را برمی‌گرداند.
- WireGuard، OpenVPN، AmneziaWG، Passwall و ترمینال بستهٔ جدا لازم دارند. صفحهٔ RayWRT Tools کمبودها را نشان می‌دهد.
- بعد از هر sysupgrade باید تم را دوباره نصب کنی.
- اگر روی گوگل وای‌فای (Gale) فریمور یا پنل RayWRT داری، به جای این از `raywrt-glass.tar.gz` استفاده کن.

</div>
