# Osobní Asistent (PWA + Firebase + Cloudflare Worker + Gemini)

Soukromý AI asistent připravený pro **Variantu B** (rozdělené Google účty):
- **Frontend (hosting):** GitHub Pages — React + Vite + TypeScript PWA (podpora *Přidat na plochu* na iOS)
- **Firebase projekt (tvůj hlavní Google účet A — plán Spark zdarma):**
  - **Firebase Authentication** (přihlášení přes Google, omezené na povolený e-mail)
  - **Cloud Firestore** (synchronizace konverzací, nastavení a FCM tokenů zařízení)
  - **Firebase Cloud Messaging (FCM)** (push notifikace pro iOS 16.4+ PWA a desktop)
- **AI Proxy (`worker/` — Cloudflare Worker zdarma, bez platební karty):**
  - Bezpečně drží tajný **`GEMINI_API_KEY` z tvého druhého Google účtu B** jako Secret (klíč nikdy není v kódu na GitHubu!).
  - Před každým požadavkem kryptograficky ověří **Firebase Auth ID token** z účtu A (`RS256`), e-mailový allowlist, povolený model a CORS origin.
  - Streamuje odpověď z Gemini Developer API přímo zpět do aplikace.

---

## 1. Lokální spuštění a ukázkový režim

```bash
npm install
npm run dev
```

Pokud zatím nemáš vyplněný `.env`, aplikace se spustí do přehledné obrazovky s možností otevřít **Ukázkový režim (Demo)**.

---

## 2. Nastavení Firebase (hlavní Google účet A)

1. Otevři [Firebase Console](https://console.firebase.google.com/) (přihlášený na **hlavním Google účtu A**).
2. Vytvoř nový projekt (zůstaneš na bezplatném plánu **Spark**).
3. Zaregistruj **Web aplikaci** (`</>`) a zkopíruj hodnoty `firebaseConfig` (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
4. **Authentication:**
   - Zapni metodu **Google**.
   - V *Settings → Authorized domains* přidej doménu GitHub Pages (`<tvuj-github-nick>.github.io`).
5. **Cloud Firestore:**
   - Vytvoř databázi (např. region `eur3` — Evropa).
   - Do záložky *Rules* vlož obsah [`firestore.rules`](./firestore.rules) a **nahraď** `TVUJ_HLAVNI_EMAIL@gmail.com` svým hlavním e-mailem.
6. **Cloud Messaging (pro iOS / Web push notifikace):**
   - V *Project Settings → Cloud Messaging → Web Push certificates* klikni na **Generate key pair**.
   - Zkopíruj veřejný klíč jako `VITE_FCM_VAPID_KEY`.
7. **Omezení Firebase Browser API klíče (doporučené):**
   - V Google Cloud Console → *APIs & Services → Credentials* najdi webový klíč a nastav *Application restrictions → Websites* na `https://<tvuj-github-nick>.github.io/*` a `http://localhost:5173/*`.

> **Poznámka:** Ve Variantě B **nepotřebuješ** ve Firebase zapínat AI Logic ani reCAPTCHA / App Check — volání Gemini zabezpečuje přímo Cloudflare Worker přes tvůj Firebase ID token.

---

## 3. Získání Gemini API klíče (druhý Google účet B)

1. Otevři [Google AI Studio](https://aistudio.google.com/) (přihlášený na **druhém Google účtu B**).
2. V levém menu klikni na **Get API key → Create API key**.
3. Klíč si nikam do GitHubu ani do frontendu nekopíruj — vložíš ho až v dalším kroku přímo jako tajnou proměnnou do Cloudflare Workeru.

---

## 4. Nasazení AI proxy (`worker/` — Cloudflare Worker, zdarma)

1. V souboru [`worker/wrangler.toml`](./worker/wrangler.toml) uprav:
   - `FIREBASE_PROJECT_ID` → ID tvého Firebase projektu z účtu A,
   - `ALLOWED_ORIGINS` → např. `https://<tvuj-github-nick>.github.io,http://localhost:5173`,
   - `ALLOWED_EMAILS` → tvůj hlavní e-mail (ten, kterým se hlásíš do aplikace).
2. Spusť ve složce `worker/`:

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npx wrangler deploy
```

3. Po nasazení ti Wrangler vypíše URL adresu Workeru (např. `https://asistent-ai-proxy.<uzivatel>.workers.dev`). Tu použiješ jako **`VITE_AI_PROXY_URL`**.
   *(Ověřit, že běží, můžeš otevřením té URL v prohlížeči — vrátí `{"ok":true,"service":"asistent-ai-proxy"}`.)*

---

## 5. Nasazení frontendu na GitHub Pages

1. Nahraj projekt do GitHub repozitáře (větev `main`).
2. V repozitáři otevři **Settings → Pages → Build and deployment → Source** a vyber **GitHub Actions**.
3. V repozitáři otevři **Settings → Secrets and variables → Actions → Variables** a přidej tyto proměnné:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_AI_PROXY_URL` *(URL tvého Cloudflare Workeru bez koncového lomítka)*
   - `VITE_ALLOWED_EMAILS` *(tvůj hlavní e-mail)*
   - `VITE_FCM_VAPID_KEY`
   - `VITE_GEMINI_MODEL` *(volitelné, výchozí `gemini-3.8-flash`)*
4. Spusť push do `main` (nebo ručně v záložce **Actions → Deploy to GitHub Pages → Run workflow**).

> Po nasazení najdeš aplikaci na `https://<tvuj-github-nick>.github.io/<nazev-repa>/`.

---

## 6. Instalace a notifikace na iPhonu (iOS 16.4+)

1. Otevři adresu své aplikace na GitHub Pages v **Safari**.
2. Klepni na **Sdílet** → **Přidat na plochu**.
3. Otevři aplikaci z **nové ikony na ploše** (nikoli ze záložky Safari!).
4. Přihlas se, otevři **Nastavení → Notifikace → Povolit notifikace** a potvrď oprávnění.

> **Do budoucna:** Až budeš chtít přidat plánované připomínky / proaktivní upozornění, můžeš použít ten samý Cloudflare Worker s **Cron Triggerem** (zdarma, bez platební karty), který přečte naplánované připomínky a odešle FCM Web Push na tokeny uložené ve Firestore (`users/{uid}/devices/{id}`).
