# What it costs to run

Estimate for **one 6-month semester, 60 students**, prices checked in December 2026. Rerun `python3 docs/cost_model.py` after changing any assumption.

## Bottom line

This assumes the platform is the students' **main place to study the course**, PYQs included, all semester. An earlier version of this page assumed 25 messages a week in short chats and was too low by two to four times.

| Usage (messages per student in a normal teaching week) | Messages in the semester | AI bill | Google Cloud | **Total** | Per student | If everyone picks Gemini |
|---|---|---|---|---|---|---|
| Moderate: 30 (the measured rate of an AI tutor built into a 309-student course) | 53,100 | ≈ ₹15,900 | ≈ ₹2,400 | **≈ ₹18,300** | ₹305 | ≈ ₹43,800 |
| **Main study tool: 60** | 106,200 | ≈ ₹31,800 | ≈ ₹2,700 | **≈ ₹34,600** | ₹577 | ≈ ₹85,700 |
| Very heavy: 120 | 212,400 | ≈ ₹63,700 | ≈ ₹3,500 | **≈ ₹67,200** | ₹1,120 | ≈ ₹1,69,400 |

Plan a budget of **₹45,000** for the semester, with alerts at 50% and 90%, and watch the first three weeks: they show which row you are on.

The editable model with every formula is the "AI cost model" Sheet; `docs/cost_model.py` computes the same numbers.

## How it is worked out

- **Semester shape:** 26 weeks: 15 teaching weeks at the normal rate, 2 weeks before mid-sem at twice it, 3 weeks before compre at three times, and 6 weeks of exams and breaks at a quarter. That is 29.5 normal weeks.
- **Tokens per message:** every message re-sends the instructions, the question, the student's code (on coding questions) and the chat so far, up to 24,000 characters (about 6,300 tokens). With conversations of 7 messages on average, that averages about **4,200 input tokens** per message. Answers average 550 tokens, plus 400 to 600 hidden "thinking" tokens billed as output.
- **Prices** per million tokens on OpenRouter (input / output): Claude Haiku 5.5 $0.10 / $0.50; GPT-6 Luna $0.10 / $0.50; Gemini 3.8 Flash $0.75 / $3.75. That is ₹0.085 a message on Claude or GPT and ₹0.71 on Gemini; ₹0.27 blended at 40% Claude, 30% GPT, 30% Gemini. OpenRouter adds 5.5% on credit purchases and an Indian card about 4%.
- **Gemini is about 78% of the bill** at a 30% share. Which model students pick matters as much as how much they use it.

**The daily cap blocks the busiest students before compre.** Each student is capped at 200,000 tokens a day. A student at three times the class average needs about 400,000 a day before compre in the "main study tool" case. Raise the cap for the course (500,000 covers it) and rely on the budget alerts instead.

**Mask checks.** One run (3 models, 2 arms) costs about ₹35.

**Ways to cut the bill:** a cheaper Gemini (`google/gemini-3.5-flash-lite`, $0.30 / $2.50) on the AI models page; prompt caching, which bills re-sent history at a fraction of the price (automatic on Gemini and GPT, needs a change for Claude); keeping less history per message.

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
