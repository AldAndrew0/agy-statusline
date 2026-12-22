# Team Zodiacale — Orchestrator (Neon) + Gemini Helium

Configurazione completa del team multi-agente per **Antigravity CLI (`agy`)**, integrata con la statusline (`ORCH: CANCER │ gemini | virgo | libra | aries`).

## Architettura a doppio modello

```text
Utente
  └─▶ cancer  [model: Orchestrator (Neon)]
        ├─ Fase Plan:    Gemini Neon (High)    → pianifica in max 5 punti
        └─ Fase Execute: Gemini Helium (High)  → esegue e coordina
              ├─ gemini  [Gemini Helium (High)]  → scouting sola lettura
              ├─ virgo   [Gemini Helium (High)]  → backend / logica / dati
              ├─ libra   [Gemini Helium (High)]  → UI / layout / stili / asset
              └─ aries   [Gemini Helium (High)]  → build / test / git / PR
```

- **Perché questa combinazione:** **Neon** si occupa di architettura, piani e decisioni ambigue; **Helium** esegue il lavoro operativo e i subagenti paralleli in modo rapido ed economico sui token.
- **Come impostare il modello principale:** `"model": "Orchestrator (Neon)"` in `~/.gemini/antigravity-cli/settings.json` (oppure selezionalo via `/model` dentro `agy`).

## Ruoli e impostazioni

| Agente | Tipo | Modello | Tool | Policy | Limite output |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`cancer`** | `mainAgent: true` | `Orchestrator (Neon)` | `read_file`, `invoke_subagent`, `manage_subagents`, `send_message`, `update_steps`, `ask_question`, `search_web` | Pianifica e delega | Max 5 punti, zero file >150 righe |
| **`gemini`** | `subagent: true` | `Gemini Helium (High)` | `read_file`, `run_command`, `send_message` | `sandbox` (read-only) | Max 5 righe (`path:lines — scopo`) |
| **`virgo`** | `subagent: true` | `Gemini Helium (High)` | `read_file`, `edit_file`, `write_file`, `send_message` | Nessuna shell | Max 5 righe (`path:lines`) |
| **`libra`** | `subagent: true` | `Gemini Helium (High)` | `read_file`, `edit_file`, `write_file`, `send_message` | Nessuna shell | Max 5 righe (`path:lines`) |
| **`aries`** | `subagent: true` | `Gemini Helium (High)` | `run_command`, `read_file`, `send_message` | `auto` | 1-2 righe (`exit 0`) / max 15 righe (errori) |

> **Variante risparmio:** se fai molto scouting su repo enormi, puoi abbassare `model` in `~/.gemini/config/agents/gemini.md` a `Gemini Helium (Medium)`.

## Impostazioni e componenti inclusi

| File nella repo | Destinazione locale | Scopo |
| :--- | :--- | :--- |
| `team/agents/*.md` | `~/.gemini/config/agents/*.md` | Definizioni statiche di `cancer`, `gemini`, `virgo`, `libra`, `aries` |
| `team/hooks/ctx_compact_guard.mjs` | `~/.gemini/config/hooks/ctx_compact_guard.mjs` | Hook `PreInvocation`: avvisa di eseguire `/compact` quando `CTX >= 60%` (poi ogni `+10%`) |
| `team/rules.template.md` | `~/.gemini/config/GEMINI.md` | Regole globali Zero Fluff, partial read `>=150` righe e team bloccato |
| `team/settings.example.json` | `~/.gemini/antigravity-cli/settings.json` | Esempio configurazione `model` + `statusLine` |

- **Opzionale (Superpowers):** se installi il plugin Superpowers, `cancer` applica automaticamente le sue metodologie (`brainstorming`, `writing-plans`, `systematic-debugging`, `verification-before-completion`) mantenendo output compatto.

## Installazione

### Automatica (consigliata)

Dalla root del repository:

```sh
# Statusline + team completo (Orchestrator Neon + subagenti Helium + hook CTX + regole)
node install.mjs --with-team

# Solo il team (senza toccare la config statusLine)
node install.mjs --team-only

# Anteprima senza scrivere file
node install.mjs --with-team --dry-run

# Forza la sovrascrittura di ~/.gemini/config/GEMINI.md (con backup in GEMINI.md.bak)
node install.mjs --team-only --force-rules

# Rimozione team (preserva GEMINI.md e la chiave model in settings.json)
node install.mjs --uninstall --team-only
```

Poi riavvia `agy` (o verifica con `/model` che sia attivo `Orchestrator (Neon)`).

> Se `~/.gemini/config/GEMINI.md` esiste già, `install.mjs` **non** lo sovrascrive a meno che tu non passi `--force-rules`. Tutti i file modificati (`settings.json`, `hooks.json`, e `GEMINI.md` in caso di `--force-rules`) vengono prima salvati come `*.bak`.

### Manuale

1. Copia `team/agents/*.md` in `~/.gemini/config/agents/`.
2. Copia `team/hooks/ctx_compact_guard.mjs` in `~/.gemini/config/hooks/` e aggiungi in `~/.gemini/config/hooks.json`:

```json
{
  "ctx-compact-guard": {
    "PreInvocation": [
      {
        "type": "command",
        "command": "node C:/Users/<TUO_UTENTE>/.gemini/config/hooks/ctx_compact_guard.mjs",
        "timeout": 5
      }
    ]
  }
}
```

3. Se non hai già un `~/.gemini/config/GEMINI.md`, copia `team/rules.template.md` come `~/.gemini/config/GEMINI.md`.
4. Imposta `"model": "Orchestrator (Neon)"` in `~/.gemini/antigravity-cli/settings.json` (vedi `team/settings.example.json`).
