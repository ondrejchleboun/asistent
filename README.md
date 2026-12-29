# Osobní Asistent (PWA + Firebase + Gemini)

Soukromý AI asistent připravený pro **Variantu A**:
- **Frontend:** React + Vite + TypeScript (PWA pro mobil i PC, podpora *Přidat na plochu* na iOS)
- **Hosting:** GitHub Pages (zdarma, HTTPS, automatický deploy přes GitHub Actions)
- **Backend / AI / Databáze:** Jeden **Firebase projekt** (plán **Spark — zdarma**) na tvém **druhém Google účtu**:
  - **Firebase Authentication** (přihlášení přes Google, omezené na povolený e-mail)
  - **Cloud Firestore** (synchronizace konverzací, nastavení a FCM tokenů zařízení)
  - **Firebase AI Logic** (přímé volání Gemini Developer API — bez vlastního proxy serveru)
  - **Firebase App Check** (reCAPTCHA v3 — ochrana proti zneužití Gemini API)
  - **Firebase Cloud Messaging (FCM)** (push notifikace pro iOS 16.4+ PWA a desktop)

---

## 1. Lokální spuštění a ukázkový režim

```bash
npm install
npm run dev
```

Pokud zatím nemáš vyplněný `.env`, aplikace se spustí do přehledné obrazovky s možností otevřít **Ukázkový režim (Demo)**.

---

## 2. Nastavení Firebase (na tvém druhém Google účtu — cca 5–10 min)

1. Otevři [Firebase Console](https://console.firebase.google.com/) (přihlášený na **druhém Google účtu**).
2. Vytvoř nový projekt (zůstaneš na bezplatném plánu **Spark**).
3. Zaregistruj **Web aplikaci** (`</>`) a zkopíruj si hodnoty `firebaseConfig` (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
4. **Authentication:**
   - Zapni metodu **Google**.
   - V *Settings → Authorized domains* přidej svou doménu GitHub Pages (`<tvuj-github-nick>.github.io`).
5. **Cloud Firestore:**
   - Vytvoř databázi (např. region `eur3` — Evropa).
   - Do záložky *Rules* vlož obsah souboru [`firestore.rules`](./firestore.rules) a **nahraď** `TVUJ_HLAVNI_EMAIL@gmail.com` e-mailem, kterým se chceš do asistenta přihlašovat.
6. **Firebase AI Logic (Gemini):**
   - V levém menu otevři *AI Services → AI Logic → Get started*.
   - Vyber **Gemini Developer API** (zdarma na free tieru). **API klíč Gemini nevkládej do kódu aplikace.**
7. **Firebase App Check (povinné pro AI Logic):**
   - V [reCAPTCHA Admin](https://www.google.com/recaptcha/admin) vytvoř klíč typu **reCAPTCHA v3** pro domény:
     - `localhost` (pokud testuješ lokálně)
     - `<tvuj-github-nick>.github.io`
   - V Firebase Console → *Security → App Check → Apps* zaregistruj svou webovou aplikaci přes **reCAPTCHA v3** a vlož **Secret key**.
   - **Site key** (veřejný klíč) si ulož jako `VITE_RECAPTCHA_SITE_KEY`.
   - *(Tip pro lokální vývoj: v App Check menu aplikace → Manage debug tokens přidej svůj debug token a dej ho do `.env` jako `VITE_APPCHECK_DEBUG_TOKEN`.)*
8. **Cloud Messaging (pro iOS / Web push notifikace):**
   - V *Project Settings → Cloud Messaging → Web Push certificates* klikni na **Generate key pair**.
   - Zkopíruj vygenerovaný veřejný klíč jako `VITE_FCM_VAPID_KEY`.
9. **Omezení API klíče (doporučený bezpečnostní krok):**
   - V Google Cloud Console → *APIs & Services → Credentials* najdi svůj webový Browser key a nastav *Application restrictions → Websites* pro `https://<tvuj-github-nick>.github.io/*` a `http://localhost:5173/*`.

---

## 3. Nasazení na GitHub Pages

1. Nahraj tento projekt do GitHub repozitáře (větev `main`).
2. V repozitáři otevři **Settings → Pages → Build and deployment → Source** a vyber **GitHub Actions**.
3. V repozitáři otevři **Settings → Secrets and variables → Actions → Variables** a přidej tyto proměnné (všechny jsou určené pro frontend, neobsahují tajný Gemini API klíč):
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_ALLOWED_EMAILS` *(tvůj hlavní e-mail, případně více oddělených čárkou)*
   - `VITE_RECAPTCHA_SITE_KEY`
   - `VITE_FCM_VAPID_KEY`
   - `VITE_GEMINI_MODEL` *(volitelné, výchozí `gemini-3.8-flash`)*
4. Spusť push do `main` (nebo ručně v záložce **Actions → Deploy to GitHub Pages → Run workflow**).

> Po nasazení najdeš aplikaci na `https://<tvuj-github-nick>.github.io/<nazev-repa>/`.

---

## 4. Instalace a notifikace na iPhonu (iOS 16.4+)

1. Otevři adresu své aplikace na GitHub Pages v **Safari**.
2. Klepni na ikonu **Sdílet** → **Přidat na plochu**.
3. Otevři aplikaci z **nové ikony na ploše** (nikoli ze záložky v Safari!).
4. Přihlas se, otevři **Nastavení → Notifikace → Povolit notifikace** a potvrď oprávnění.

> **Poznámka k budoucím připomínkám:** Tato verze už ukládá FCM token každého tvého zařízení do Firestore (`users/{uid}/devices/{id}`). Až budeš chtít přidat proaktivní upozornění a plánované připomínky, stačí doplnit jednoduchý spouštěč (např. *Cloud Function* nebo *Cloudflare Worker* s cronem), který pošle Web Push zprávu na uložené tokeny.
