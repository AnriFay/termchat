# termchat

> WhatsApp, Messenger a Gmail v jednom okně. Vypadá a ovládá se jako terminál.

![termchat](docs/screenshot.png)

termchat je desktopová aplikace pro Windows postavená na Electronu. Zobrazuje oficiální webové verze služeb
(web.whatsapp.com, facebook.com/messages, mail.google.com) a přebarví je do terminálového vzhledu.
Okolo je rozhraní ve stylu tmuxu a Midnight Commanderu: sidebar, stavový řádek a lišta s klávesami F1–F12.

Aplikace neobchází žádné API ani protokol. Každá služba je normální webová stránka ve vlastní izolované
session, takže přihlášení zůstává uložené.

## ⬇ Stažení

Stáhni si nejnovější verzi z **[Releases](../../releases/latest)**:

| Soubor | Pro koho |
|---|---|
| `termchat-Setup-<verze>.exe` | **doporučeno**: instalátor bez admin práv, zástupce na ploše a v Startu, odinstalace přes Nastavení Windows |
| `termchat-<verze>-win-x64.zip` | přenosná verze: rozbal kamkoli a spusť `termchat\termchat.exe` |

### Microsoft Defender / SmartScreen

Exe není digitálně podepsané, protože podpisový certifikát stojí stovky eur ročně. Windows proto při prvním
spuštění ukáže modré okno **„Systém Windows ochránil váš počítač“**:

1. Klikni na **Další informace** (malý odkaz pod textem).
2. Objeví se tlačítko **Přesto spustit**. Klikni na něj.

U instalátoru se to stane jen jednou, nainstalovaná aplikace se pak spouští bez varování.
U zipu varování předejdeš takhle: před rozbalením na zip klikni pravým tlačítkem → **Vlastnosti** →
dole zaškrtni **Odblokovat** → **OK**.

## Klávesy

| Klávesa | Akce |
|---|---|
| **F1–F4** | první až čtvrtá služba (pořadí si nastavíš v F9) |
| **F5** | znovu načíst službu (Shift+F5 bez cache) |
| **F6 / F7** | předchozí / další služba |
| **F8** | příkazová paleta |
| **F9** | nastavení |
| **F10** | nápověda |
| **F11** | celá obrazovka |
| **F12** | schovat do lišty |
| Esc | zavřít okno nastavení, nápovědy nebo palety |

Lišta s klávesami je dole v okně a dá se na ni i klikat.

## Nastavení (F9)

![nastavení](docs/settings.png)

- **Služby:** přidat (jedním klikem Telegram, Discord, Slack, Instagram, LinkedIn, Outlook, Teams nebo druhý Gmail, případně vlastní adresu), přejmenovat, změnit pořadí, vypnout, zoom, notifikace a zvuk pro každou službu zvlášť, odhlásit (smazat data služby).
- **Vzhled:** 4 motivy (phosphor, amber, cyan, synth), velikost písma, terminálový reskin služeb, monospace písmo, hranaté rohy, převrácení světlých stránek, jednobarevný režim, CRT scanlines, úvodní animace.
- **Notifikace:** režim nerušit, notifikace a zvuk podle služby.
- **Spouštění:** spustit s Windows, při autostartu schovat do lišty, křížek okno schová nebo zavře.
- **Výkon:** postupné načítání služeb, kontrola pravopisu.

![amber](docs/amber.png)

## Jak funguje reskin

Weby WhatsAppu, Facebooku i Gmailu staví vzhled na CSS proměnných. termchat jich na stránce najde stovky,
podle jasu a sytosti je přemapuje do palety motivu a přidá monospace písmo a hranaté rohy. Světlé stránky
s barvami napevno nejdřív převrátí do tmavé (podobně jako Dark Reader), fotky a videa zůstanou v původních barvách.

Nejlepší výsledek v Gmailu dostaneš s tmavým motivem: v Gmailu klikni na **ozubené kolo** vpravo nahoře →
sekce **Motiv** → **Zobrazit vše** → **Tmavý** → **Uložit**.

Když weby změní kód, může se reskin místy rozbít. Vypneš ho v **F9 → vzhled → terminálový reskin**.

## Dobré vědět

- **Messenger:** messenger.com Meta v dubnu 2026 zrušila, Messenger na počítači teď běží jen na `facebook.com/messages` a potřebuješ k němu účet Facebooku.
- **Přihlášení do Googlu** může někdy hlásit „nebezpečný prohlížeč“. termchat se hlásí jako Chrome, takže by to mělo projít. Když ne, zkus F5 nebo přihlášení potvrzením v telefonu.
- **Rychlost:** nejdřív se načte aktivní služba, ostatní až po ní. První start po instalaci je pomalejší, protože Defender kontroluje nové soubory a služby se přihlašují.
- Data (přihlášení a nastavení) jsou v `%APPDATA%\termchat`. Odinstalace je nemaže.

![nápověda](docs/help.png)

## Ze zdrojáků

Potřebuješ [Node.js](https://nodejs.org) 20 nebo novější.

```bash
git clone https://github.com/AnriFay/termchat.git
cd termchat
npm install
npm start             # spustí aplikaci
npm run pack:win      # dist/win-unpacked/termchat.exe
npm run installer:win # dist/termchat-Setup-<verze>.exe (potřebuje NSIS makensis)
npm run zip:win       # dist/termchat-<verze>-win-x64.zip
```

## Struktura

```
src/main.js          hlavní proces: okno, F-klávesy, lišta, oprávnění a notifikace, autostart
src/preload.js       bezpečný most mezi rámem a hlavním procesem
src/renderer.js      služby, načítací obrazovka, nastavení, nápověda, paleta
src/skin.js          terminálový reskin běžící uvnitř služeb
src/style.css        motivy a vzhled rámu
build/installer.nsi  instalátor (NSIS)
```

## Licence

MIT. Písmo JetBrains Mono je pod licencí SIL OFL 1.1 (`src/fonts/OFL.txt`).
