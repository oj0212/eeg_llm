# What it costs to run

Estimate for **one 6-month semester, 60 students**, prices checked in December 2026. Rerun `python3 docs/cost_model.py` after changing any assumption.

## Bottom line

This assumes the platform is the students' **main place to study the course**, PYQs included, all semester, mostly in study mode (the AI beside the slides, reading the page on screen). An earlier version of this page assumed 25 messages a week in short chats and was too low.

| Usage (messages per student in a normal teaching week) | Messages in the semester | AI bill | Google Cloud | **Total** | Per student | If everyone picks Gemini |
|---|---|---|---|---|---|---|
| Moderate: 30 (the measured rate of an AI tutor built into a 309-student course) | 53,100 | ≈ ₹10,900 | ≈ ₹2,400 | **≈ ₹13,200** | ₹221 | ≈ ₹25,100 |
| **Main study tool: 60** | 1,06,200 | ≈ ₹21,700 | ≈ ₹2,700 | **≈ ₹24,500** | ₹408 | ≈ ₹48,100 |
| Very heavy: 120 | 2,12,400 | ≈ ₹43,500 | ≈ ₹3,500 | **≈ ₹47,000** | ₹783 | ≈ ₹94,200 |

Models: Claude Haiku 5.5, GPT-6 Luna and Gemini 3.5 Flash-Lite, chosen 40% / 30% / 30%. Plan a budget of **₹35,000** with alerts at 50% and 90%, and watch the first three weeks: they show which row you are on.

The editable model with every formula is the "AI cost model" Sheet (its "Model options" sheet prices every model family); `docs/cost_model.py` computes the same numbers.

## How it is worked out

- **Semester shape:** 26 weeks: 15 teaching weeks at the normal rate, 2 weeks before mid-sem at twice it, 3 weeks before compre at three times, and 6 weeks of exams and breaks at a quarter. That is 29.5 normal weeks.
- **Tokens per message:** every message re-sends the instructions, the chat so far (up to 24,000 characters, about 6,300 tokens) and, in study mode, the text of the page on screen and its neighbours (about 1,500 tokens). With conversations of 7 messages on average, that averages about **5,700 input tokens** per message. Answers average 550 tokens, plus about 400 hidden "thinking" tokens billed as output.
- **Prices** per million tokens on OpenRouter (input / output), December 2026: Claude Haiku 5.5 $0.10 / $0.50; GPT-6 Luna $0.10 / $0.50; Gemini 3.5 Flash-Lite $0.30 / $2.50. That is about ₹0.10 a message on Claude or GPT and ₹0.39 on Gemini. OpenRouter adds 5.5% on credit purchases and an Indian card about 4%.
- **Gemini 3.8 Flash** is $0.75 / $3.75 only until 31 December 2026 (a launch discount); from 1 January it is $1.50 / $7.50, about ₹1.64 a message. Using it for the Gemini share would bring the main case to about ₹65,000.

**The daily cap.** Each student is capped at 6 lakh tokens a day (raised from 2 lakh). A student at three times the class average needs about 5.2 lakh a day before compre in the main case; the budget alerts, not the cap, guard the total.

**Mask checks.** One run (3 models, 2 arms) costs about ₹35.

**Ways to cut the bill:** prompt caching, which bills re-sent history at a tenth of the price (automatic on Gemini and GPT, needs a change for Claude); keeping less history per message.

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
