# What it costs to run

Estimate for **one 6-month semester, 60 students**, prices checked in December 2026. Rerun `python3 docs/cost_model.py` after changing any assumption.

## Bottom line

| Usage | AI messages (semester) | AI bill (OpenRouter, incl. fees) | Google Cloud (Firebase, incl. 18% GST) | **Total** |
|---|---|---|---|---|
| Light: 10 messages per student per week | 10,800 | ≈ ₹2,000 ($21) | ≈ ₹2,000 ($21) | **≈ ₹4,000** |
| **Expected: 25 per student per week** | 27,000 | ≈ ₹5,000 ($53) | ≈ ₹2,200 ($23) | **≈ ₹7,200** |
| Heavy: 60 per student per week, longer chats | 64,800 | ≈ ₹16,800 ($176) | ≈ ₹2,700 ($28) | **≈ ₹19,500** |

Plan a budget of **₹12,000** for the semester and set alerts at 50% and 90%. The AI bill is most of it; Firebase stays mostly inside its free tier at this class size.

## How the AI bill is worked out

Models (December 2026; see and test them on the **AI models** page): Claude Haiku 5.5, GPT-6 Luna and Gemini 3.8 Flash. Prices per million tokens on OpenRouter (input / output): Claude Haiku 5.5 $0.10 / $0.50; GPT-6 Luna $0.10 / $0.50; Gemini 3.8 Flash $0.75 / $3.75. OpenRouter adds a 5.5% fee when credits are bought; an Indian card adds roughly 4% (forex markup and GST on it).

The earlier defaults are being retired: OpenAI shuts GPT-4o mini down on 14 January 2027, so the platform no longer uses it.

An average message carries about 2,500 input tokens (system prompt and question, recent chat history, and the student's code on coding questions) and returns 350 to 450 tokens. All three models also "think" before answering, billed as output; the platform asks for low effort and hides the thinking, about 300 tokens a message.

| Model | Cost per message |
|---|---|
| Gemini 3.8 Flash | ₹0.43 |
| Claude Haiku 5.5 | ₹0.06 |
| GPT-6 Luna | ₹0.05 |
| Mix used above (40% Claude, 30% GPT, 30% Gemini) | ₹0.17 |

Gemini 3.8 Flash costs about seven times the other two. If every student picked Gemini, the expected case rises to about ₹12,700 for AI. If budget matters more than matching the three vendors' quality tiers, `google/gemini-3.5-flash-lite` ($0.30 / $2.50) is cheaper; change it on the AI models page.

**Mask checks.** One run of the mask check (3 models, 2 arms, judged by a Sonnet-class model) costs about ₹35. Run it before activating an experiment and after any change to models or arm instructions.

**Hard ceiling.** Each student is capped at 200,000 tokens a day (changeable per course, assignment or question). Even if all 60 students hit the cap on Gemini on the same day, that day costs about ₹1,600. Lower the cap for labs if you want a tighter guarantee.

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
