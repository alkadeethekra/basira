# Basira — AI Accessibility Reading Assistant

**Basira** (بصيرة, "insight") is a bilingual English/Arabic web app that helps people who are blind, have low vision, or find dense printed text hard to read. Take a photo of a document, such as a medication label, discharge instructions, a sign or a letter, and Basira will:

- **Read it aloud** in English or Arabic
- **Summarize it** in plain, jargon-free language
- **Pull out the key details** such as doses, dates, names and warnings
- **Answer follow-up questions** about the same photo, typed or spoken
- **Flag health-related documents** with a reminder to confirm details with a pharmacist or doctor

## Tech stack

| Layer | What it uses |
|---|---|
| Frontend | Next.js 14 (App Router), React 18, TypeScript |
| Backend | Next.js API routes that call the Anthropic API from the server, so the API key never reaches the browser |
| AI | Claude Sonnet 4.6. One multimodal call reads the text, detects the language and writes the summary; there is no separate OCR step |
| Voice | Web Speech API: `SpeechSynthesis` for read-aloud and `SpeechRecognition` for voice questions, both running in the browser |
| Accessibility | Atkinson Hyperlegible font, high-contrast mode and adjustable text size |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer
- An Anthropic API key from [console.anthropic.com](https://console.anthropic.com/)

### Install and run

```bash
npm install
cp .env.local.example .env.local
# Open .env.local and replace the placeholder with your real ANTHROPIC_API_KEY
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

> **Note:** `.env.local` is listed in `.gitignore`. Never commit your API key.

### Other scripts

| Command | What it does |
|---|---|
| `npm run build` | Builds the app for production |
| `npm start` | Runs the production build |
| `npm run lint` | Lints the code |

## How it works

1. **Analyze (`POST /api/analyze`):** the photo is sent to Claude as a base64 image. Claude returns JSON with the document's language, its type, a spoken-style summary, the key details and a flag for medical content.
2. **Ask (`POST /api/ask`):** the Anthropic API keeps no memory between requests. To support follow-up questions, the browser keeps the whole conversation, including the original image, and sends it again with every question.

## Project structure

```
app/
├── page.tsx              # Client UI: photo capture, read-aloud, voice input, chat
├── layout.tsx            # Fonts and metadata
├── globals.css           # Accessibility-first styles
└── api/
    ├── analyze/route.ts  # First turn: analyze a new photo
    └── ask/route.ts      # Later turns: follow-up questions
lib/
├── anthropic.ts          # Server-only helper that calls the Messages API
└── prompt.ts             # Shared system prompt
types.ts                  # Shared TypeScript types
.env.local.example        # Template for your API key
```

## Disclaimer

Basira is a reading aid, not medical advice. Always confirm dosages, drug interactions and important health information with a pharmacist or doctor.
