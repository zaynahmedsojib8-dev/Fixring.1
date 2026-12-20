# Zynx Player — Gmail OTP Login + User Database Setup

App-e ekhon **Gmail OTP login** ache, ar login kora user-der record joma hoy
**alada database-e** (app-er phone-er local data theke alada, server-e thake).
Backend code repo-te ready: `netlify/functions/auth-*.mjs` +
`netlify/lib/authLib.mjs`. Database holo Netlify Blobs store `zynx-auth`.

> **Sotti kotha agei bole dai:** Code ready, kintu Gmail-e asol OTP pathanor
> jonno server-e 2-ta jinish bosate hobe (nicher 2 ar 3 number step). Eta
> na korle app-e "Server setup needed" dekhabe ar name/PIN login ager motoi
> cholbe. Secret gulo **chat-e amake pathaben na** — nijer Netlify/GitHub
> dashboard-e bosaben.

---

## 1. Backend deploy (Netlify)

Repo ta Netlify site-er sathe connected thakle GitHub push-ei auto deploy
hoye jabe. Notun kore bosale: netlify.com → Add new site → Import an existing
project → ei GitHub repo select koro. Build setting `netlify.toml` thekei
asbe (publish `site`, functions `netlify/functions`).

Deploy hole backend URL hobe jemon: `https://YOUR-SITE.netlify.app`
- `POST /api/auth/request-otp` — Gmail-e 6-digit code pathay (10 min valid,
  5 bar vul try hole lock, 60 sec resend cooldown)
- `POST /api/auth/verify-otp` — code verify kore user record save kore +
  session token dey
- `GET /api/auth/me` — login kora user-er fresh info
- `/api/admin/users` — apnar admin dashboard (niche dekhen)

## 2. Netlify env vars bosao (Site settings → Environment variables)

| Key | Kotha theke / ki diba |
|---|---|
| `AUTH_SECRET` | Ekta lomba random lekha (nijer moto baniye dao, 32+ character). OTP hash ar login token sign kore. |
| `ADMIN_KEY` | Apnar private admin password. Keu jeno na jane. |
| Mail provider (ekta choose koro) | Niche dekho |

**Mail option A — Resend (free, easy):**
1. resend.com-e nijer Gmail diye signup koro (free tier ache).
2. API Keys → create → key ta copy koro.
3. Netlify env: `RESEND_API_KEY` = oi key,
   `MAIL_FROM` = `Zynx Player <onboarding@resend.dev>`
4. Free test mode-e Resend sudhu **nijer account-er Gmail-ei** mail pathate
   pare (onboarding@resend.dev diye). Sob user-ke pathate chaile nijer
   domain verify korte hoy (Resend dashboard-ei guide ache).

**Mail option B — Gmail SMTP:**
1. Google Account → Security → 2-Step Verification ON → App passwords →
   "Zynx Player" nam diye ekta App Password banao (16 letter-er code).
2. Netlify env: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`,
   `SMTP_USER=apnar@gmail.com`, `SMTP_PASS=` oi 16-letter code ta,
   `MAIL_FROM=apnar@gmail.com`

**Zero-setup mode (default):** mail provider na bosale OTP ta app-er
screen-ei dekhabe, mail pathano lagbe na. Eta testing-er jonno soja, kintu
keu onno-r email bosalei login korte parbe. Public release-er age env
`AUTH_REQUIRE_MAIL=true` diye eta OFF kore Resend/SMTP bosaben.

## 3. GitHub variable bosao (APK jeno server-e connect hoy)

GitHub repo → Settings → Secrets and variables → Actions → Variables →
New variable:
- Name: `ANDROID_API_BASE_URL`
- Value: `https://YOUR-SITE.netlify.app` (trailing slash chara)

Tarpor porer commit/push-ei CI oi URL diye APK banabe, ar app-e Gmail login
"Server ready" hobe. (Web version Netlify site thekei same-origin-e cholbe,
extra kichu lagbe na.)

## 4. User database dekha / user-ke help kora (Admin)

Browser-e khulo: `https://YOUR-SITE.netlify.app/api/admin/users`
- ADMIN_KEY dao → **Load users** → sob login kora user-er list:
  name, Gmail, joined date, last login, koybar login korse, device, IP.
- Search box-e name/Gmail likhe khuj te paro — kono user problem-e porle
  ekhane tar record dekhe help korte parba.
- **Delete** button: oi user-er record muche felbe (se abar OTP diye login
  korle notun account hobe).

API diyeo cholbe (header `X-Admin-Key: <ADMIN_KEY>`):
- `GET /api/admin/users` — full list (JSON)
- `GET /api/admin/users?email=kar@gmail.com` — ekjon-er record
- `DELETE /api/admin/users?email=kar@gmail.com` — delete

## 5. User-er flow (app-e ja dekhbe)

1. Login page-e **Login with Gmail OTP** card → Gmail lekho → **Send OTP**
2. Gmail inbox-e 6-digit code ashbe (Spam folder-o check korte bolbe)
3. Code + name (notun account hole) → **Verify & Login**
4. Server-e record save hoye jay sathe sathei; app-e oi name/email diye
   login hoye jay, Party member list-e oi nam dekhay.
5. Header profile menu theke **Disconnect Gmail** kora jabe.

## Security note

- OTP phone/db-te plain text-e thake na — HMAC hash joma thake, 10 minute-e expire.
- Login token 30 din valid, server secret diye signed.
- ADMIN_KEY chara admin dashboard-e user list dekha jay na.
- Tobe eta **local app-er login**, bank-grade account na — server
  (Netlify) password gulo strong rakho, ADMIN_KEY/AUTH_SECRET karor sathe share koro na.
