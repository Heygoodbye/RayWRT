<p align="center">
  <img src="htdocs/luci-static/raywrt/logo.svg" alt="RayWRT logo" width="128" height="128">
</p>
<h1 align="center">RayWRT</h1>
<h3 align="center">داشبورد روتر و اپ‌های ویندوز و اندروید</h3>
<p align="center" dir="rtl">یه پنل مدرن با آمار زنده مصرف اینترنت، مدیریت وی‌پی‌ان و مسیریابی مستقیم ایران.<br>روترت رو از پنل وب، ویندوز یا اندروید کنترل کن.</p>
<p align="center">
  <a href="https://github.com/Heygoodbye/RayWRT/releases/tag/v1.3.1"><img src="https://img.shields.io/badge/release-v1.3.1-29ba79" alt="Release v1.3.1"></a>
  <img src="https://img.shields.io/badge/OpenWrt-25.12.5-1685c5" alt="OpenWrt 25.12.5">
  <img src="https://img.shields.io/badge/apps-Windows%20%7C%20Android-29ba79" alt="Windows and Android apps">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-697782" alt="Apache 2.0 license"></a>
</p>
<p align="center"><a href="https://github.com/Heygoodbye/RayWRT/releases/tag/v1.3.1">📥 دانلود آخرین نسخه</a></p>
<p align="center"><a href="english.md">English</a> · <a href="FA.md">فارسی</a></p>

---

<div dir="rtl">

> **🧪 فریمور روی <span dir="ltr">Google WiFi AC-1304 (Gale) / OpenWrt 25.12.5</span> تست شده. نسخهٔ جداگانهٔ تم و ابزارها هم روی <span dir="ltr">ZTE MF269 / OpenWrt 24.10.5</span> تست کاربری شده. مدل‌ها و نسخه‌های دیگه هنوز تأیید نشده‌ان.**

<span dir="ltr">RayWRT</span> یه تم تیره و سبز برای <span dir="ltr">LuCI</span> داره، با داشبورد زنده و ابزارهایی که مدیریت روتر رو راحت‌تر می‌کنن. برنامه ویندوز و اندروید هم داره تا از گوشی یا کامپیوتر روترت رو کنترل کنی. این پروژه رو [<span dir="ltr">Heygoodbye</span>](https://github.com/Heygoodbye) ساخته و همه اطلاعاتش از خود روتر میاد؛ صفحات اصلی <span dir="ltr">OpenWrt</span> هم همچنان در دسترس هستن.

## 🎨 نصب تم و ابزارها بدون فلش فریمور

**[دانلود تم و ابزارهای نسخهٔ ۱.۱.۰](https://github.com/Heygoodbye/RayWRT/releases/tag/theme-v1.1.0)** · [راهنمای نصب فارسی](portable/FA.md) · [English](portable/MF269.md)

این نسخه برای <span dir="ltr">ZTE MF269 / OpenWrt 24.10.5</span> است. طبق تأیید کاربر، تم، صفحهٔ اصلی و Tools، اینترنت وای‌فای/LTE و ترمینال روی دستگاه دوستش کار می‌کنن. این با تست کامل همهٔ قابلیت‌ها فرق داره؛ مدل‌ها و نسخه‌های دیگه هنوز تأیید نشده‌ان و نصب‌کننده فقط همین مدل و نسخه رو قبول می‌کنه.

فایل آرشیو تم رو از ریلیز بگیر، بکاپ تنظیمات بساز، با SCP داخل `/tmp` بریز و بعد از استخراج، `sh install.sh` رو اجرا کن. راهنما دستورهای دقیق، چک‌سام و برگشت از نصب رو داره. نیازی به sysupgrade یا ریبوت نیست و تنظیمات فعلی شبکه، LTE، وای‌فای و VPN حفظ می‌شن. **فریمور Gale رو روی MF269 فلش نکن.**

نصب خودکار Passwall فعلاً غیرفعاله و بسته‌های سازگار باید جدا نصب بشن. دقت آمار مصرف، مسیریابی ایران/WireGuard روی MF269، امنیت ترمینال و برگشت از نصب هنوز تأیید کامل نشده. اپ‌های ویندوز/اندروید همچنان فریمور RayWRT می‌خوان و نصب فقط تم رو قبول نمی‌کنن. ارتقای درجا از آرشیو آزمایشی قبلی پشتیبانی نمی‌شه. [جزئیات ریلیز به فارسی و انگلیسی](RELEASE_NOTES_THEME_v1.1.0.md)

## 🆕 تغییرات نسخهٔ ۱.۳.۱

وقتی VPN هنوز داره وصل می‌شه، حالا می‌تونی متوقفش کنی: «توقف و خاموش کردن» یا OFF. قبلاً تا چند دقیقه OFF قبول نمی‌شد. برای این، هم پنل روتر و هم اپ ویندوز رو به ۱.۳.۱ ببر. اپ ویندوز حالا روترهایی رو هم که RayWRT روی OpenWrt خام نصب شده می‌شناسه. اپ اندروید همون ۱.۲ هست. [توضیحات](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.3.1)

## 🆕 تغییرات نسخهٔ ۱.۳.۰

اپ ویندوز حالا ترمینال، ارسال فایل به روتر، بکاپ گرفتن و برگردوندن، نصب فریمور، ریست فکتوری و آپدیت خودکار داره. ترمینال و ارسال فایل روی روترهای بدون RayWRT هم کار می‌کنن. پنل روتر همون ۱.۲.۱ و اپ اندروید همون ۱.۲ هستن. [توضیحات](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.3.0)

## 🆕 تغییرات نسخهٔ ۱.۲.۱

وقتی VPN قطع بشه، روتر خودش همون VPN رو دوباره وصل می‌کنه. اپ ویندوز هم دیگه قاب ویندوز نداره و دکمه‌هاش داخل خود اپ هستن. اپ اندروید همون ۱.۲ هست. [توضیحات](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.2.1).

## تغییرات نسخهٔ ۱.۲

اپ ویندوز و اندروید با ظاهر تازهٔ Liquid Glass، فارسی و انگلیسی، از نو ساخته شدن. پنل روتر هم صفحهٔ VPN ROUTING، پشتیبانی از OpenVPN و AmneziaWG و قطع اینترنت هر دستگاه رو گرفته. این نسخه فریمور جدید نداره و فریمور پایه همون ۱.۱ هست؛ پنل جدید با `raywrt-glass.tar.gz` نصب می‌شه. [همهٔ تغییرات و روش نصب](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.2).

## تغییرات نسخهٔ ۱.۱

مشکل اینترنت بعد از بوت با حفظ تنظیمات، وقتی تونل هرگز وصل نشده یا با keepalive فعال دیگر پاسخ نمی‌دهد، رفع شد: تا اتصال تونل، ترافیک از اینترنت معمولی می‌رود؛ این قابلیت قطع اینترنت هنگام خرابی VPN نیست. مشکل آمار مصرف بعد از نصب و نمودار اینترنت هم رفع شد. دریافت اطلاعات اضافی کمتر شده و رفرش سریع مثل قبل است. اپ‌ها فریمور <span dir="ltr">RayWRT</span> را بررسی می‌کنند؛ ذخیرهٔ وای‌فای <span dir="ltr">WPA2/WPA3</span> و پایداری اتصال بهتر شده. [جزئیات تغییرات فارسی و انگلیسی](RELEASE_NOTES_v1.1.md)

## 🧪 روی چی تست شده؟

| بخش | نسخه / دستگاه |
| --- | --- |
| روتر | <span dir="ltr">Google WiFi AC-1304 (Gale)</span> |
| <span dir="ltr">OpenWrt</span> | <span dir="ltr">25.12.5 / r33051-f5dae5ece4</span> |
| تارگت و پروفایل | <span dir="ltr">ipq40xx/chromium / google_wifi</span> |
| بسته فریمور | <span dir="ltr">RayWRT 1.1.0</span> |
| برنامه ویندوز | <span dir="ltr">Windows x64</span>، <span dir="ltr">WPF / .NET</span> |
| برنامه اندروید | اندروید ۸ به بالا |

✅ ساخت فریمور، بررسی مشخصات ایمیج، فایل‌های داخلش و <span dir="ltr">checksum</span> با موفقیت انجام شده.

📦 نسخه ۱.۱ توی <span dir="ltr">GitHub</span> به‌صورت انتشار معمولی منتشر شده. ساخت و بررسی ایمیج موفق بوده؛ تست رسمی نصب تمیز هنوز مونده. شماره نسخه برنامه‌ها جدا از فریموره.

## 📊 داشبورد و ظاهر <span dir="ltr">LuCI</span>

- تم تیره و سبز، کارت‌های گرد و سایه‌دار، با دکمه روشن/خاموش کردن پس‌زمینه تزئینی.
- منوی کناری قابل جمع شدن، جست‌وجوی تنظیمات و زیرمنوی برنامه‌های <span dir="ltr">LuCI</span>.
- ظاهر مناسب موبایل با نوار شناور <span dir="ltr">Home</span>، <span dir="ltr">Tools</span>، <span dir="ltr">Passwall</span>، <span dir="ltr">Terminal</span> و <span dir="ltr">More</span>.
- نمایش زنده <span dir="ltr">CPU</span>، <span dir="ltr">RAM</span>، مدت روشن بودن روتر، کل مصرف اینترنت، نسخه فریمور و کرنل، ساعت، بار سیستم و فضای ذخیره‌سازی.
- وضعیت <span dir="ltr">WAN</span>، آدرس <span dir="ltr">IP</span>، سرعت دانلود و آپلود و نمودار ترافیک اخیر.
- لیست دستگاه‌ها با <span dir="ltr">IP</span>، نوع اتصال، دانلود، آپلود و مصرف روزانه.
- وضعیت <span dir="ltr">Wi-Fi</span> و اسم شبکه‌ها، دسترسی به تنظیمات بی‌سیم، بکاپ، ارتقا و ریبوت.

![داشبورد LuCI](docs/screenshots/dashboard.png)

اسم دستگاه‌ها و تشخیص <span dir="ltr">Wi-Fi</span> یا <span dir="ltr">LAN</span> از اطلاعات <span dir="ltr">DHCP</span> و اتصال‌های شبکه میاد. اگه اطلاعات کافی نباشه، دستگاه <span dir="ltr">Unknown</span> می‌مونه. دما هم فقط وقتی نمایش داده می‌شه که سنسور معتبر <span dir="ltr">CPU</span> یا <span dir="ltr">SoC</span> موجود باشه؛ روی <span dir="ltr">Gale</span> فعلاً دمای معتبر <span dir="ltr">CPU</span> نداریم. وضعیت <span dir="ltr">Connected</span> برای <span dir="ltr">WAN</span> یعنی رابط وصله، نه اینکه اینترنت حتماً کار می‌کنه.

## 🧰 ابزارهای <span dir="ltr">RayWRT</span>

- کارت‌های دسترسی سریع و دسته‌بندی <span dir="ltr">VPN</span>، شبکه، سیستم، عیب‌یابی و ابزارهای پیشرفته.
- تشخیص جداگانه اینکه یه ابزار نصب شده، تنظیم شده یا در حال اجراست.
- تشخیص مدیر بسته و معماری روتر، بررسی مخزن‌ها و فضای خالی و نمایش لاگ نصب.
- نصب و عملیات مسیریابی در پس‌زمینه، همراه با نمایش پیشرفت برای جلوگیری از درخواست‌های طولانی <span dir="ltr">XHR</span>.
- دسترسی به <span dir="ltr">Passwall 2</span>، <span dir="ltr">WireGuard</span>، <span dir="ltr">Xray</span>، <span dir="ltr">sing-box</span>، <span dir="ltr">OpenVPN</span> و <span dir="ltr">ttyd</span>، اگه بسته مناسبشون موجود باشه.
- میان‌بر تنظیمات رابط‌ها، مسیرها، فایروال، <span dir="ltr">Wi-Fi</span>، بسته‌ها، بکاپ، حافظه و لاگ‌ها.
- باز کردن صفحه اصلی مدیریت <span dir="ltr">OpenVPN</span> و پشتیبانی از <span dir="ltr">WireGuard</span> موقع ساخت رابط شبکه.

ابزارهای اختیاری رو خودت هر وقت خواستی نصب می‌کنی. اینکه یه ابزار توی لیست هست، یعنی ازش پشتیبانی می‌کنیم؛ لزوماً از قبل نصب یا روشن نیست. نصب <span dir="ltr">Passwall</span> روی این نسخه از مخزن امضاشده <span dir="ltr">APK</span> استفاده می‌کنه و مشکل تداخل <span dir="ltr">ip-tiny</span> و <span dir="ltr">ip-full</span> رو توی همون عملیات نصب حل می‌کنه<span dir="ltr">. Passwall</span> نصب‌شده حتی اگه خاموش باشه یا هنوز تنظیمش نکرده باشی، <span dir="ltr">Installed</span> نمایش داده می‌شه.

![ابزارهای RayWRT](docs/screenshots/raywrt-tools.png)

![اطلاعات و ابزارهای سیستم](docs/screenshots/system-tools.png)

## 📈 مصرف اینترنت

اینجا می‌تونی کل دانلود و آپلود، مصرف امروز و دیروز، ۷ و ۳۰ روز اخیر، مصرف هر دستگاه و تاریخچه روزانه رو ببینی.

بخش‌های <span dir="ltr">Overview</span>، <span dir="ltr">Devices</span>، <span dir="ltr">History</span>، <span dir="ltr">Diagnostics</span> و <span dir="ltr">Settings</span> هم برای دیدن آمار و تنظیماتش هستن. می‌تونی مدت نگهداری آمار و فاصله ذخیره‌سازی رو تنظیم کنی یا با تأیید خودت تاریخچه رو پاک کنی. شمارنده‌های زنده توی <span dir="ltr">RAM</span> می‌مونن و مجموع روزانه هر چند وقت یک‌بار ذخیره می‌شه.

این عددها ترافیکیه که <span dir="ltr">RayWRT</span> ثبت کرده؛ ممکنه با صورتحساب شرکت اینترنت یکی نباشن. مجموع <span dir="ltr">WAN</span> و دستگاه‌ها هم به خاطر ترافیک خود روتر و نحوه تشخیص دستگاه‌ها می‌تونه فرق داشته باشه.

![مصرف اینترنت](docs/screenshots/data-usage.png)

## 🇮🇷 <span dir="ltr">WireGuard</span> و <span dir="ltr">Iran Direct</span>

با <span dir="ltr">Iran Direct</span>، ترافیک **<span dir="ltr">IPv4</span> ایران** از اینترنت معمولی <span dir="ltr">WAN</span> می‌ره و بقیه ترافیک <span dir="ltr">IPv4</span> از مسیر پیش‌فرض <span dir="ltr">WireGuard</span> انتخاب‌شده عبور می‌کنه.

می‌تونی تونل و <span dir="ltr">WAN</span> رو جدا انتخاب کنی، لیست <span dir="ltr">IP</span>های ایران رو آپدیت کنی و تعداد محدوده‌ها، زمان آخرین آپدیت و وضعیت مسیر رو ببینی. لیست دانلودشده قبل از استفاده بررسی می‌شه و وقتی قابلیت روشنه، به‌صورت دوره‌ای هم آپدیت می‌شه. این بخش جدول <span dir="ltr">nftables</span> و مسیریابی خودش رو داره و مستقل از <span dir="ltr">Passwall</span> کار می‌کنه.

وقتی <span dir="ltr">Enable</span> رو می‌زنی، رابط <span dir="ltr">full-tunnel</span> انتخاب‌شده و مسیر پیش‌فرضش آماده می‌شن. اگه بررسی مسیر موفق نباشه، تغییراتی که موقع فعال‌سازی انجام شده برمی‌گردن<span dir="ltr">. Disable</span> یا حذف رابط انتخاب‌شده هم قوانین <span dir="ltr">RayWRT</span> رو پاک می‌کنه.

این قابلیت فقط برای <span dir="ltr">IPv4</span>ه و <span dir="ltr">IPv6</span> رو تغییر نمی‌ده. یه <span dir="ltr">peer</span> معتبر با <code dir="ltr">0.0.0.0/0</code>، سرور قابل دسترس و تنظیم درست فایروال لازمه. روشن بودن رابط یا وجود مسیر به‌تنهایی تأیید نمی‌کنه که <span dir="ltr">handshake</span> موفق بوده؛ وضعیت <span dir="ltr">handshake</span> رو باید جدا بررسی کنی. هیچ کلید، آدرس سرور یا کانفیگ شخصی داخل فریمور نیست.

![مسیریابی مستقیم ایران](docs/screenshots/wireguard-iran-routing.png)

## 💻 ترمینال داخل پنل

ترمینال <span dir="ltr">root</span> با <span dir="ltr">ttyd</span> و <span dir="ltr">xterm.js</span> داخل خود <span dir="ltr">LuCI</span> باز می‌شه. دکمه‌های <span dir="ltr">Connect</span> و <span dir="ltr">Disconnect/Stop</span>، نمایش وضعیت و چیدمان مناسب موبایل داره. دسترسی از نشست <span dir="ltr">LuCI/RayWRT</span> و ابزار مدیریت ترمینال انجام می‌شه. بعد از کارت ترمینال رو <span dir="ltr">Stop</span> کن؛ این بخش دسترسی کامل مدیریتی به روتر داره.

## 🎮 تست پینگ و عیب‌یابی

تست‌ها هم‌زمان از خود روتر برای سایت <span dir="ltr">OpenWrt</span> و سرورهای اروپایی این بازی‌ها اجرا می‌شن:

- <span dir="ltr">World of Warcraft</span>
- <span dir="ltr">League of Legends EUW / EUNE</span>
- <span dir="ltr">Escape from Tarkov</span>
- <span dir="ltr">World of Tanks</span>
- <span dir="ltr">Fortnite</span> در آلمان، فرانسه و بریتانیا
- <span dir="ltr">PUBG</span>

نتیجه‌ها پینگ، <span dir="ltr">packet loss</span>، تعداد پاسخ‌ها و میانگین و بازه پینگ سرورهای هر بازی رو نشون می‌دن. موقع اجرای دوباره، نتیجه قبلی می‌مونه و <span dir="ltr">Testing</span> نمایش داده می‌شه<span dir="ltr">. IP</span> خام سرورهای بازی هم نمایش داده نمی‌شه و به جاش اسم یا شماره سرور رو می‌بینی. این تست <span dir="ltr">ICMP</span>ه و تضمین نمی‌کنه پینگ داخل بازی دقیقاً همین باشه.

![تست پینگ بازی‌ها](docs/screenshots/gaming-diagnostics.png)

## 📱 برنامه ویندوز و اندروید

| بخش | کارهایی که می‌تونی انجام بدی |
| --- | --- |
| 🔌 اتصال روتر | ورود با <span dir="ltr">SSH</span>، دیدن وضعیت اتصال، <span dir="ltr">Refresh</span> و تأیید <span dir="ltr">fingerprint</span> روتر؛ رمز ورود ذخیره نمی‌شه. |
| 🌐 <span dir="ltr">Passwall 2</span> | روشن/خاموش، عوض کردن نود، اضافه کردن لینک نود یا سابسکریپشن، آپدیت دستی سابسکریپشن‌ها، حذف کانفیگ‌هایی که امکان حذفشون هست و باز کردن <span dir="ltr">LuCI</span>. |
| 🛡️ <span dir="ltr">WireGuard</span> | دیدن، وصل و قطع کردن تونل‌ها؛ وارد کردن فایل <code dir="ltr">.conf</code> یا متن کانفیگ؛ اضافه کردن رابط واردشده به <span dir="ltr">zone</span> فایروال <span dir="ltr">WAN</span> و هماهنگ کردن تونل انتخاب‌شده با <span dir="ltr">Iran Direct</span>. |
| 🧰 ابزارهای روتر | تست ۱۵ مقصد تنظیم‌شده، مدیریت <span dir="ltr">Wi-Fi</span> در باندهای ۲٫۴ و ۵ گیگاهرتز، تغییر اسم شبکه و رمز و ریبوت با تأیید. |
| 🎨 ظاهر | ظاهر Liquid Glass یکسان در ویندوز و اندروید، فارسی و انگلیسی، روشن و تیره. |

هر دو برنامه اطلاعات واقعی <span dir="ltr">UCI</span> و <span dir="ltr">ubus</span> رو با <span dir="ltr">SSH</span> از روتر می‌گیرن. مجموعه ۱۵ مقصد شامل سایت <span dir="ltr">OpenWrt</span> و سرورهای بازی اروپاست<span dir="ltr">. SSH Connected</span> یعنی اتصال <span dir="ltr">SSH</span> برقرار شده و <span dir="ltr">WireGuard Connected</span> یعنی رابط فعاله؛ هیچ‌کدوم به‌تنهایی اینترنت یا <span dir="ltr">handshake</span> رو تأیید نمی‌کنن.

برای استفاده، <span dir="ltr">SSH</span> و دسترسی کافی روی روتر لازمه. برنامه تونل رو روی روتر مدیریت می‌کنه و روی خود گوشی یا کامپیوتر <span dir="ltr">VPN</span> ایجاد نمی‌کنه.

عکس‌های زیر از نسخهٔ ۱.۱ برنامه ویندوز هستن و ظاهر نسخهٔ ۱.۲ فرق کرده؛ برنامه اندروید هم همین بخش‌های اصلی رو داره.

<p><img src="docs/screenshots/windows-passwall.png" alt="Passwall ویندوز" width="360"> <img src="docs/screenshots/windows-router-tools.png" alt="ابزارهای روتر در ویندوز" width="360"></p>

## 📥 دانلود

1. [فریمور گوگل وای‌فای <span dir="ltr">Gale</span> — <span dir="ltr">OpenWrt 25.12.5</span>](https://github.com/Heygoodbye/RayWRT/releases/download/v1.1/raywrt-1.1.0-gale-sysupgrade.bin)
2. [نصب‌کننده ویندوز ۶۴ بیتی](https://github.com/Heygoodbye/RayWRT/releases/download/v1.3.1/RayWRT-v1.3.1-Windows-x64-Setup.exe)
3. [اپ یونیورسال اندروید — اندروید ۸ به بالا](https://github.com/Heygoodbye/RayWRT/releases/download/v1.2/RayWRT-v1.2-Android-universal.apk)

4. [پنل جدید روتر، RayWRT Glass — فقط <span dir="ltr">Gale</span>](https://github.com/Heygoodbye/RayWRT/releases/download/v1.3.1/raywrt-glass.tar.gz)

توضیحات انتشار و هش <span dir="ltr">SHA256</span>: [ویندوز و پنل، ۱.۳.۱](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.3.1) · [اندروید، ۱.۲](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.2) · [فریمور، ۱.۱](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.1)

## 🚀 چطور نصب کنم؟

### روش پیشنهادی: نصب فایل انتشار گیت‌هاب — فقط <span dir="ltr">Gale</span>

فایل <code dir="ltr">raywrt-1.1.0-gale-sysupgrade.bin</code> رو از [بخش انتشار گیت‌هاب](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.1) دانلود کن و از پنل روتر نصبش کن. این روش پیشنهادی نصب ماست.

این فایل برای روتریه که از قبل <span dir="ltr">OpenWrt</span> داره؛ برای نصب مستقیم روی فریمور اصلی گوگل نیست. اگه هنوز فریمور گوگل رو داری، اول [راهنمای نصب <span dir="ltr">OpenWrt</span> روی گوگل وای‌فای](https://openwrt.org/toh/google/wifi) رو دنبال کن.

1. کامپیوتر رو با کابل شبکه به روتر وصل کن. پنل رو با آدرس فعلی روتر، معمولاً <code dir="ltr">http://192.168.1.1</code>، باز کن و وارد شو.
2. از مسیر <span dir="ltr">System → Backup / Flash Firmware</span> بکاپ تنظیمات رو دانلود کن. یه ایمیج سالم برای برگشت هم نگه دار و [راهنمای بازیابی](release/raywrt-1.1.0-gale/GALE_RECOVERY.md) رو بخون.
3. فایل فریمور رو از بخش انتشار گیت‌هاب بگیر. اگه خواستی، از بخش بازشونده پایین هش فایل دانلودشده رو با هش توضیحات انتشار مقایسه کن.
4. توی بخش <span dir="ltr">Flash new firmware image</span> فایل <code dir="ltr">.bin</code> رو آپلود کن و نتیجه بررسی سازگاری رو بخون. اگه ناسازگاری دیدی، با گزینه اجبار ادامه نده. ایمیج پیام تغییر <span dir="ltr">swconfig</span> به <span dir="ltr">DSA</span> داره؛ تنظیمات ناسازگار رو نگه ندار.
5. برای اولین نصب تمیز، تیک <span dir="ltr">Keep settings and retain the current configuration</span> رو بردار. این کار تنظیمات قبلی، رمز وای‌فای و کانفیگ‌های وی‌پی‌ان رو پاک می‌کنه. اگه از یه نسخه سازگار <span dir="ltr">RayWRT</span> ارتقا می‌دی و تنظیمات رو نگه می‌داری، پیش‌فرض‌های نصب جدید جای تنظیمات شخصی‌ات رو نمی‌گیرن.
6. فلش رو تأیید کن، برق رو قطع نکن و منتظر ریبوت بمون. بعد از نصب تمیز دوباره به شبکه روتر وصل شو و <code dir="ltr">http://192.168.1.1</code> رو باز کن. اسم پیش‌فرض هر دو وای‌فای <span dir="ltr">RayWRT</span> می‌شه؛ بعدش رمز مدیریت، امنیت وای‌فای، اینترنت و وی‌پی‌ان رو تنظیم کن.

<details>
<summary>🔐 اختیاری: بررسی هش فایل در پاورشل ویندوز — برای باز کردن کلیک کن</summary>

این دستور فقط فایل دانلودشده رو بررسی می‌کنه؛ فریمور رو نصب یا فلش نمی‌کنه. توی پوشه‌ای که فایل رو دانلود کردی، <span dir="ltr">PowerShell</span> رو باز کن و این دستور رو بزن:

<div dir="ltr">

```powershell
Get-FileHash .\raywrt-1.1.0-gale-sysupgrade.bin -Algorithm SHA256
```

</div>

نتیجه رو با هش <span dir="ltr">SHA256</span> فریمور توی [توضیحات انتشار گیت‌هاب](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.1) مقایسه کن. اگه یکی نبودن، فایل رو دوباره دانلود کن و فلش نکن.

</details>

### اپ ویندوز

1. نصب‌کننده رو از لینک بالا بگیر و روی ویندوز ۶۴ بیتی اجرا کن.
2. اپ رو باز کن، آدرس روتر، نام کاربری <span dir="ltr">SSH</span> — معمولاً <span dir="ltr">root</span> — و رمز رو وارد کن و وصل شو.
3. قبل از تأیید، اثر انگشت <span dir="ltr">SSH</span> رو با اثر انگشت معتبر روتر مقایسه کن. روتر باید از کامپیوتر قابل دسترسی باشه و <span dir="ltr">SSH</span> روشن باشه.

### اپ اندروید

1. فایل <span dir="ltr">APK</span> یونیورسال رو روی گوشی با اندروید ۸ یا جدیدتر دانلود کن.
2. برای مرورگر یا فایل‌منیجری که فایل رو باز می‌کنه، اجازه «نصب برنامه‌های ناشناس» رو بده و اپ رو نصب کن. بعدش می‌تونی این اجازه رو خاموش کنی.
3. به شبکه روتر وصل شو، اپ رو باز کن، آدرس و اطلاعات ورود <span dir="ltr">SSH</span> رو وارد کن و قبل از اتصال اثر انگشت رو بررسی کن.

اپ‌ها روتر رو کنترل می‌کنن؛ نصب اپ، فریمور رو فلش نمی‌کنه و روی خود گوشی یا کامپیوتر وی‌پی‌ان نمی‌سازه.

## 🔧 سورس و ساخت پروژه

| مسیر | چی داخلشه؟ |
| --- | --- |
| <code dir="ltr">htdocs/</code>، <code dir="ltr">ucode/</code>، <code dir="ltr">root/</code> و <code dir="ltr">Makefile</code> | رابط و قالب‌ها، <span dir="ltr">helper</span>ها، سرویس‌ها، <span dir="ltr">ACL</span> و مشخصات بسته |
| <code dir="ltr">companion/</code> | سورس برنامه ویندوز و نصب‌کننده |
| <code dir="ltr">android/</code> | سورس اندروید، اسکریپت ساخت، تست‌ها و مجوز کتابخانه‌ها |
| <code dir="ltr">tests/</code> | تست‌های مربوط به روتر |
| <code dir="ltr">release/raywrt-1.1.0-gale/</code> | ورودی‌های ثابت ساخت و سورس فریز‌شده بسته |
| <code dir="ltr">docs/screenshots/</code> | اسکرین‌شات‌ها |

برای ساخت فریمور روی <span dir="ltr">Ubuntu</span> یا <span dir="ltr">WSL2</span>، [راهنمای <span dir="ltr">Gale</span>](BUILD_GALE_1.1.0.md) و [راهنمای لینوکس](release/raywrt-1.1.0-gale/BUILD.md) رو دنبال کن. نسخه‌های مشخص‌شده <span dir="ltr">OpenWrt</span> و <span dir="ltr">feed</span>ها و پروفایل <code dir="ltr">google_wifi</code> رو تغییر نده. اسم خروجی <code dir="ltr">raywrt-1.1.0-gale-sysupgrade.bin</code> است.

قبل از ارتقا بکاپ بگیر، [راهنمای بازیابی <span dir="ltr">Gale</span>](release/raywrt-1.1.0-gale/GALE_RECOVERY.md) رو بخون و متادیتا و <span dir="ltr">SHA256</span> رو چک کن. در نصب جدید اسم شبکه‌های پیش‌فرض هر دو باند <code dir="ltr">RayWRT</code> می‌شه؛ اسم شبکه‌ای که خودت تنظیم کرده باشی موقع ارتقا حفظ می‌شه.

ویندوز از <code dir="ltr">companion/RayWRT.Companion.csproj</code> با <span dir="ltr">SDK</span> مشخص‌شده ساخته می‌شه. برای اندروید هم [راهنما](android/README.md) و <code dir="ltr">android/build.ps1</code> رو ببین؛ اسکریپت ابزارها رو می‌گیره و یه کلید امضای محلی می‌سازه. کلیدها، بکاپ‌ها و کش ساخت وارد <span dir="ltr">Git</span> نمی‌شن.

📥 فایل <span dir="ltr">sysupgrade</span>، نصب‌کننده ویندوز و <span dir="ltr">APK</span> یونیورسال اندروید توی <span dir="ltr">GitHub Releases</span> هستن ([فریمور ۱.۱](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.1)، [ویندوز ۱.۲.۱](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.2.1)، [اندروید ۱.۲](https://github.com/Heygoodbye/RayWRT/releases/tag/v1.2)). هش <span dir="ltr">SHA256</span> هر فایل هم توی توضیحات انتشار هست.

## 🙏 مجوز و تشکر از پروژه‌های دیگه

سورس <span dir="ltr">RayWRT</span> با مجوز [<span dir="ltr">Apache-2.0</span>](LICENSE) منتشر شده. کتابخانه‌های دیگه مجوز خودشون رو دارن؛ فایل مجوز <span dir="ltr">xterm.js</span> و <span dir="ltr">notices</span> اندروید هم داخل سورس هستن.

- [<span dir="ltr">OpenWrt</span>](https://github.com/openwrt/openwrt) و [<span dir="ltr">LuCI</span>](https://github.com/openwrt/luci): فریمور، <span dir="ltr">UCI/ubus</span>، مدیریت اصلی روتر و زیرساخت تم و بسته‌ها.
- [<span dir="ltr">farshidmousavii/iran-ip-ranges</span>](https://github.com/farshidmousavii/iran-ip-ranges): لیست <span dir="ltr">IPv4</span> ایران با مجوز <span dir="ltr">MIT</span>.
- [<span dir="ltr">Openwrt-Passwall/openwrt-passwall2</span>](https://github.com/Openwrt-Passwall/openwrt-passwall2): برنامه <span dir="ltr">Passwall 2</span>.
- [<span dir="ltr">Openwrt-Passwall/openwrt-passwall-build</span>](https://github.com/Openwrt-Passwall/openwrt-passwall-build): ساخت و مخزن بسته‌های <span dir="ltr">APK</span>.
- [<span dir="ltr">saeed9400/IRAN_Passwall2</span>](https://github.com/saeed9400/IRAN_Passwall2): ایده مسیریابی ایران و مرجع نصب برای فریمورهای سازگار با <span dir="ltr">opkg</span>؛ اسکریپت <span dir="ltr">opkg</span> روی نسخه <span dir="ltr">APK</span> فعلی اجرا نمی‌شه.
- [<span dir="ltr">WireGuard</span>](https://www.wireguard.com/)، [<span dir="ltr">Xray-core</span>](https://github.com/XTLS/Xray-core)، [<span dir="ltr">sing-box</span>](https://github.com/SagerNet/sing-box) و [<span dir="ltr">OpenVPN</span>](https://github.com/OpenVPN/openvpn): بخش‌های اختیاری <span dir="ltr">VPN</span> و پروکسی.
- [<span dir="ltr">ttyd</span>](https://github.com/tsl0922/ttyd) و [<span dir="ltr">xterm.js</span>](https://github.com/xtermjs/xterm.js): اتصال و نمایش ترمینال.
- [<span dir="ltr">SSH.NET</span>](https://github.com/sshnet/SSH.NET): <span dir="ltr">SSH</span> ویندوز؛ [<span dir="ltr">mwiede/JSch</span>](https://github.com/mwiede/jsch) و [<span dir="ltr">Bouncy Castle</span>](https://github.com/bcgit/bc-java): <span dir="ltr">SSH</span> و رمزنگاری اندروید.
- [<span dir="ltr">.NET</span>](https://github.com/dotnet/runtime) و [<span dir="ltr">NSIS</span>](https://nsis.sourceforge.io/): محیط اجرا و نصب‌کننده ویندوز.

ممنون از سازنده‌ها و همه کسایی که توی این پروژه‌ها کمک کردن 💚 <span dir="ltr">RayWRT</span> یه پروژه مستقله و محصول رسمی <span dir="ltr">Google</span> یا پروژه‌های بالا نیست.

</div>
