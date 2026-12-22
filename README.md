# Antigravity CLI (`agy`) Custom Status Line

Status bar in tempo reale per **Google Antigravity CLI (`agy`)**, zero dipendenze esterne, zero token consumati, compatibile con **Windows, macOS e Linux** (Node.js >= 18).

## Cosa mostra

- **Riga 1:** percorso corrente e branch Git (`*` se dirty), modello attivo e reasoning effort, modalità (`auto`, `accept-edits`, `plan`, `default`), stato agente, eventuale stato `remote`, conteggio subagenti, badge sandbox (`sbx`), costo stimato (se presente) e barra **CTX** con percentuale e token usati/massimi.
- **Riga 2:** tutte le barre quota **5h** e **7d** riportate da `agy` (barra di avanzamento, `%` usata e countdown al reset `↻ <tempo>`), con adattamento automatico alla larghezza del terminale.
- **Riga 3:** stato dell'orchestratore (`ORCH: CANCER`) e dei subagenti del team (`gemini`, `virgo`, `libra`, `aries`).

## Installazione su qualsiasi dispositivo

Prerequisiti: `agy` CLI installato e **Node.js >= 18** (`node -v`).

```sh
git clone https://github.com/AldAndrew0/agy-statusline.git
cd agy-statusline
node install.mjs
```

Poi riavvia `agy` (oppure esegui `/statusline enable` dentro la sessione aperta).

Cosa fa `install.mjs`:
- Copia `statusline.mjs` in `~/.gemini/antigravity-cli/statusline.mjs` (su macOS/Linux imposta anche `chmod 755`).
- Crea un backup di `settings.json` in `settings.json.bak` se già presente.
- Aggiunge/aggiorna solo la chiave `statusLine` in `~/.gemini/antigravity-cli/settings.json`, preservando tutte le altre impostazioni.
- Su Windows, se il percorso utente contiene spazi, genera automaticamente uno script wrapper `statusline.cmd`.

Opzioni aggiuntive:

```sh
node install.mjs --dry-run     # Mostra cosa cambierebbe senza scrivere file
node install.mjs --uninstall   # Rimuove script e chiave statusLine da settings.json
```

### Setup manuale (solo `statusline.mjs`)

1. Copia `statusline.mjs` in `~/.gemini/antigravity-cli/statusline.mjs` (`%USERPROFILE%\.gemini\antigravity-cli\statusline.mjs` su Windows).
2. Aggiungi in `~/.gemini/antigravity-cli/settings.json`:

```json
{
  "statusLine": {
    "type": "command",
    "command": "node C:/Users/<TUO_UTENTE>/.gemini/antigravity-cli/statusline.mjs",
    "enabled": true,
    "padding": 0,
    "stack_with_default": false
  }
}
```

> Su macOS/Linux usa il percorso `/Users/<TUO_UTENTE>/.gemini/antigravity-cli/statusline.mjs` o `/home/<TUO_UTENTE>/.gemini/antigravity-cli/statusline.mjs`. Su Windows evita virgolette interne `\"...\"` nel campo `command`.

## Team (Orchestrator Neon + Gemini Helium)

La repo include anche il setup completo del **Team Zodiacale** pronto da installare sugli altri dispositivi:

- **Modello principale:** `Orchestrator (Neon)` — **Gemini Neon (High)** pianifica in max 5 punti, **Gemini Helium (High)** esegue.
- **4 subagenti fissi su `Gemini Helium (High)`:** `gemini` (scout read-only), `virgo` (logica/backend), `libra` (UI/asset), `aries` (test/build/git).
- **Hook CTX al 60%:** `ctx_compact_guard.mjs` avvisa quando lanciare `/compact` (poi ogni `+10%`).
- **Regole globali:** Zero Fluff, partial read `>=150` righe, team bloccato (non sovrascrive un `~/.gemini/config/GEMINI.md` già presente senza `--force-rules`).

```sh
# Installa statusline + team completo
node install.mjs --with-team

# Oppure solo il team (senza toccare statusLine)
node install.mjs --team-only

# Anteprima senza modifiche / rimozione team
node install.mjs --with-team --dry-run
node install.mjs --uninstall --team-only
```

Dettagli completi e installazione manuale in [team/README.md](team/README.md) e [team/settings.example.json](team/settings.example.json).

## Anteprima, test e debug

```sh
node preview.mjs   # Anteprima a 120 e 80 colonne con payload di esempio
node --test        # Esegue i test unitari (statusline + installer)
```

Per salvare l'ultimo payload JSON grezzo inviato da `agy` (in `last-payload.json` accanto a `statusline.mjs`), imposta temporaneamente `AGY_STATUSLINE_DEBUG=1`.

## Crediti

Basato su [FranDeSa456/agy-statusline](https://github.com/FranDeSa456/agy-statusline), esteso con la riga di stato del team agenti (`ORCH: CANCER`) e cache locale CTX.
