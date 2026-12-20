# What it costs to run

Estimate for **one 6-month semester, 60 students**, prices checked in December 2026. Rerun `python3 docs/cost_model.py` after changing any assumption.

## Bottom line

| Usage | AI messages (semester) | AI bill (OpenRouter, incl. fees) | Google Cloud (Firebase, incl. 18% GST) | **Total** |
|---|---|---|---|---|
| Light: 10 messages per student per week | 10,800 | ≈ ₹3,300 ($35) | ≈ ₹2,000 ($21) | **≈ ₹5,300** |
| **Expected: 25 per student per week** | 27,000 | ≈ ₹8,200 ($87) | ≈ ₹2,200 ($23) | **≈ ₹10,500** |
| Heavy: 60 per student per week, longer chats | 64,800 | ≈ ₹27,600 ($291) | ≈ ₹2,700 ($28) | **≈ ₹30,300** |

Plan a budget of **₹15,000** for the semester and set alerts at 50% and 90%. The AI bill is most of it; Firebase stays mostly inside its free tier at this class size.

## How the AI bill is worked out

Prices per million tokens on OpenRouter (input / output): Claude Haiku 4.5 $1 / $5; GPT-4o mini $0.15 / $0.60; Gemini 2.5 Flash $0.30 / $2.50. OpenRouter adds a 5.5% fee when credits are bought; an Indian card adds roughly 4% (forex markup and GST on it).

An average message carries about 2,400 input tokens (system prompt and question, recent chat history, and the student's code on coding questions) and returns 350 to 450 tokens. Gemini also "thinks" before answering, billed as output; the platform caps that at 1,024 tokens (about 500 on average).

| Model | Cost per message |
|---|---|
| Claude Haiku 4.5 | ₹0.44 |
| Gemini 2.5 Flash | ₹0.28 |
| GPT-4o mini | ₹0.05 |
| Mix used above (40% Claude, 30% GPT, 30% Gemini) | ₹0.28 |

If every student picked Claude, the expected case rises to about ₹13,000 for AI. Switching to larger models (e.g. Claude Sonnet) multiplies the AI bill by about 3.

**Hard ceiling.** Each student is capped at 200,000 tokens a day (changeable per course, assignment or question). Even if all 60 students hit the cap on Claude on the same day, that day costs about ₹1,900. Lower the cap for labs if you want a tighter guarantee.

## Google Cloud (Firebase)

| Item | Semester estimate |
|---|---|
| Firestore reads and writes (drafts, chat logs, editor activity) | $4 to $8; free tier covers 50k reads and 20k writes a day |
| Cloud Functions (chat and the rest) | $2 to $5; free tier covers 2M requests and 180k vCPU-seconds a month |
| Hosting (app and Python runtime, ~14 MB per student, cached) and Storage (materials) | ~$3 |
| Function images kept between deploys (Artifact Registry) | ~$6 |
| Backups: Firestore managed daily backups and point-in-time recovery | ~$1.50 |
| GST on the invoice | 18% |

Two settings that would change this:

- **Backups:** use Firestore's managed backups (`BACKUP_BUCKET=managed`). The nightly export function instead bills one read per stored document per night, about **$80 (₹7,600)** over a semester.
- **Warm chat instance:** `CHAT_MIN_INSTANCES=1` avoids a slow first answer. Turn it on for lab hours only; left on all semester it costs about **$50 (₹4,700)**.

## Keeping the bill predictable

1. Buy OpenRouter credits in larger top-ups (the 5.5% fee has an $0.80 minimum) and turn on its low-balance email. Credits expire after a year.
2. Set a Google Cloud budget at ₹3,000 with 50/90/100% alerts.
3. Use the per-assignment token and turn limits in the assignment builder for exams or busy labs.
4. Watch actual usage weekly: the chats export lists tokens for every message, and OpenRouter's dashboard shows spend per model.
