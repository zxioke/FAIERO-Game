# FIERO

FIERO (also styled **F(AI)ero**) is the research artifact for a CHI Play '26 paper on AI-assisted, card-based collaborative story creation. It is a real-time, three-player online game in which players co-author a short story by drafting heroes, villains, and weapons; an LLM-based assistant suggests how to integrate the players' drafts at the end of each round, and the final selection is made by the players themselves through face-to-face discussion.

This repository contains the implementation that accompanies the paper: server, web client, AI orchestration module, and configuration scaffolding.

## Overview

FIERO is structured as three rounds:

1. **Hero round** — each of three players independently authors one hero character.
2. **Villain round** — players collectively draw a shared **Location** card, then each drafts a villain. The LLM is asked to *select* one of the three player-authored villains and explain its choice. Players then discuss and decide.
3. **Weapon round** — players collectively draw a shared **Opportunity** card, then each drafts a weapon. The LLM is asked to select one weapon conditioned on the heroes and the AI-selected villain. Players again decide through discussion.

A final "story suggestion" pass integrates the three rounds and surfaces concise plot-advancement recommendations.

The LLM is constrained, by its system prompt, to *select among player-authored drafts* rather than invent new content, and to *justify* the selection. The shared storyboard does not lock to the AI's choice — face-to-face discussion has the last word. See the paper's Appendix for the full prompt set.

## Tech stack

- **Backend**: Node.js, Express, Socket.IO
- **Frontend**: native HTML / CSS / JavaScript (no framework)
- **AI**: OpenAI-compatible chat completions endpoint
  - Text: `gpt-4` (decision support `max_tokens=1000`, final-stage story suggestion `max_tokens=800`; both `temperature=0.7`)
  - Images: `gpt-4o-image` invoked via `/v1/chat/completions`, aspect ratio 1:1
- **Persistence**: per-room JSON files under `data/`

## Requirements

- Node.js ≥ 16
- npm ≥ 8
- An API key for an OpenAI-compatible provider (only required to exercise AI features)
- A modern browser with WebSocket support

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Configure your AI provider (see "Configuration" below)
cp .env.example .env
# edit .env and set AI_BASE_URL and AI_API_KEY

# 3. Start the server
npm start
# or, with auto-restart during development:
npm run dev
```

Then open <http://localhost:3001> in a browser.

Convenience launchers are also provided:
- macOS / Linux: `./start.sh`
- Windows: `start.bat`

## Configuration

AI credentials are read from environment variables. The recommended workflow is a local `.env` file (which is gitignored):

```dotenv
AI_BASE_URL=https://api.openai.com
AI_API_KEY=sk-...
# PORT=3001   # optional override
```

`ai-config.js` reads these at startup. If `AI_API_KEY` is left as the placeholder `your-api-key-here`, the server still runs but AI features will fail at call time with an authentication error — the browser console will warn you. To swap in a different OpenAI-compatible endpoint, change `AI_BASE_URL` only; no code change is needed.

In the browser, you may alternatively define `window.AI_BASE_URL` and `window.AI_API_KEY` before `ai-config.js` loads. **Do not commit a client-side file containing a real key.**

## LAN play

To let other devices on the same network join a session:

```bash
# Find your machine's LAN address (macOS: ipconfig getifaddr en0; Linux: hostname -I; Windows: ipconfig)
```

Then have other devices visit `http://<your-lan-ip>:3001`.

## Project structure

```
.
├── server.js            # Express + Socket.IO server, room state, AI orchestration
├── ai-service.js        # OpenAI-compatible client (text + image)
├── ai-config.js         # Reads AI_BASE_URL / AI_API_KEY from env
├── index.html           # Single-page client
├── script-simple.js     # Client logic (rooms, cards, modals, AI calls)
├── styles.css           # Styling
├── i18n.js              # UI internationalization (EN / 中文)
├── package.json
├── start.sh / start.bat # Launchers
├── data/                # Per-room JSON state + uploaded/generated images (gitignored)
├── villain-stories-storage/   # Per-round villain story snapshots (gitignored)
├── weapon-stories-storage/    # Per-round weapon story snapshots (gitignored)
└── tests/               # Playwright tests
```

## How the AI suggestion pipeline works

For every villain/weapon-round suggestion, the server:

1. Collects the current room state (all three player drafts for the round, plus prior rounds' agreed content).
2. Builds a structured user prompt of the form:
   ```
   Room ID: ...
   Timestamp: ...
   [Hero Stories]
     Hero 1: ...
     Hero 2: ...
     Hero 3: ...
   [Villain Stories]
     Villain 1: ...
     ...
   ```
3. Combines it with a role-conditioned system prompt (hero / villain / weapon / story-director). All system prompts instruct the model to respond in the same language as the user input, and to **select** one of the player-authored drafts rather than invent new content.
4. Calls the chat-completions endpoint, parses the response, and broadcasts the resulting suggestion (plus rationale) over Socket.IO to all players in the room.

System prompts are defined in [`ai-service.js`](ai-service.js) (`getSystemPrompt`) and in [`script-simple.js`](script-simple.js) (final-stage director prompt). The exact wording matches the verbatim listing in the paper's Appendix.

## Reproducibility

This repository is released as part of FIERO's reproducibility artifact. Companion materials — the 20 physical card assets in print-ready formats, the complete prompt set, and (under the original IRB approval) the de-identified study artifacts including per-team final stories, questionnaire responses, interview transcripts with English translations, per-round room-state JSON dumps, and LLM-as-Judge raw verdicts — will be released on the Open Science Framework.

## License

MIT — see source headers. The accompanying study artifacts will be released under their own license at the time of publication.
