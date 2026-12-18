# termchat

> WhatsApp, Messenger a Gmail v jednom okně. Vypadá jako terminál.

![termchat](docs/screenshot.png)

termchat je malá desktopová aplikace (Electron) pro Windows. Zobrazuje oficiální
webové verze služeb (web.whatsapp.com, facebook.com/messages, mail.google.com)
v jednom okně a obaluje je terminálovým rozhraním: sidebar ve stylu tmuxu,
stavový řádek jako ve vimu, příkazovou paletu a barevné motivy.

Neobchází žádné API ani protokol. Každá služba běží jako normální webová stránka
ve vlastní izolované session, takže přihlášení zůstává uložené mezi spuštěními.

## Funkce

- **3 služby hned po startu**: WhatsApp, Messenger, Gmail. Přes `:add` přidáš další (Slack, Discord, Outlook…).
- **Počty nepřečtených** v sidebaru, ve stavovém řádku, v titulku okna i v tooltipu ikony v liště. Když přijde nová zpráva a okno není aktivní, ikona v hlavním panelu bliká.
- **Notifikace** ze všech služeb (WhatsApp a Gmail si o povolení řeknou samy).
- **Příkazová paleta** (`Ctrl+K`) s doplňováním.
- **4 motivy**: `phosphor` (zelený), `amber`, `cyan`, `synth`.
- **Monospace písmo i uvnitř chatů** (`:mono`), volitelné přebarvení chatů do barvy motivu (`:tint`) a CRT scanlines (`:crt`).
- **Schování do lišty**: křížek okno jen schová, aplikace dál přijímá zprávy.
- Odkazy z e-mailů a chatů se otevírají ve výchozím prohlížeči.

![paleta](docs/palette.png)

## Klávesy

| Klávesa | Akce |
|---|---|
| `Ctrl+K` / `Ctrl+Shift+P` | příkazová paleta |
| `Ctrl+1` … `Ctrl+9` | přepnout na službu |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | další / předchozí služba |
| `Ctrl+R` | znovu načíst službu |
| `F11` | celá obrazovka |
| `Ctrl+Shift+I` | DevTools aktuální služby |

V paletě: `Tab` doplní, `↑ ↓` vybírá, `Enter` spustí, `Esc` zavře.

## Příkazy

| Příkaz | Co dělá |
|---|---|
| `whatsapp`, `gmail`, `2` … | přepne službu |
| `theme [phosphor\|amber\|cyan\|synth]` | motiv (bez argumentu přepne na další) |
| `mono on\|off` | monospace písmo uvnitř chatů |
| `tint on\|off` | přebarví chaty do barvy motivu (i obrázky) |
| `crt on\|off` | scanlines na rámu okna |
| `clean on\|off` | skryje horní lištu Facebooku v Messengeru |
| `tray on\|off` | křížek schová okno / ukončí aplikaci |
| `add <název> <https://url>` | přidá službu, např. `add slack https://app.slack.com/client` |
| `rm <název>` | odebere službu |
| `reload`, `home`, `back`, `open` | obnovit, domů, zpět, otevřít v prohlížeči |
| `hide`, `q` | schovat do lišty, ukončit |

## Instalace

### Hotový build

1. Stáhni `termchat-win-x64.zip` z [Releases](../../releases).
2. Rozbal ho kamkoli, třeba do `C:\Users\<ty>\Apps\termchat`.
3. Spusť `termchat.exe`.
4. Windows SmartScreen napoprvé ukáže „Systém Windows ochránil váš počítač“, protože exe není podepsané. Klikni na **Další informace** → **Přesto spustit**.
5. Přihlas se: WhatsApp přes QR kód z telefonu, Messenger účtem Facebooku, Gmail účtem Google.

### Ze zdrojáků

Potřebuješ [Node.js](https://nodejs.org) 20 nebo novější.

```bash
git clone https://github.com/AnriFay/termchat.git
cd termchat
npm install
npm start          # spustí aplikaci
npm run pack:win   # vytvoří dist/termchat-win32-x64/termchat.exe
```

Nová verze s tagem (`git tag v0.2.0 && git push --tags`) se přes GitHub Actions
sama sestaví a přiloží do Releases.

## Dobré vědět

- **Messenger**: Meta v dubnu 2026 zrušila messenger.com i desktopovou aplikaci. Messenger na počítači teď funguje jen přes `facebook.com/messages`, takže potřebuješ účet Facebooku. Příkaz `:clean` schová horní lištu Facebooku. Když Facebook změní stránku a rozložení se rozbije, vypni ho přes `:clean off`.
- **Přihlášení do Googlu** někdy hlásí „Tento prohlížeč nebo aplikace nemusí být bezpečné“. termchat se proto hlásí jako běžný Chrome, ale Google to může kdykoli zpřísnit. Když se to stane, zkus `:reload`. Pokud to nepomůže, přihlas se přes passkey nebo potvrzení v telefonu.
- **Monospace uvnitř chatů** (`:mono`) přepisuje písmo cizích webů. Když se někde rozbije ikona, vypni ho přes `:mono off`.
- Data služeb (cookies, přihlášení) a `config.json` jsou v `%APPDATA%\termchat`.
- Aplikace jen zobrazuje oficiální weby, podobně jako Ferdium nebo Rambox. Neautomatizuje posílání zpráv.

## Struktura

```
src/main.js      hlavní proces: okno, lišta, zkratky, oprávnění, konfigurace
src/preload.js   bezpečný most mezi rámem a hlavním procesem
src/index.html   rám aplikace
src/renderer.js  sidebar, webview služeb, paleta, stavový řádek
src/style.css    motivy a terminálový vzhled
```

## Licence

MIT
