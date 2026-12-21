"""Six-month cost model for the CNDL course platform, 60 students. All prices USD."""
USD_INR = 95.0                  # mid-market, Dec 2026
OPENROUTER_FEE = 0.055          # on credit top-ups (card)
CARD_FX = 0.04                  # Indian card forex markup + GST on it, approx
GST = 0.18                      # on Google Cloud invoices in India

PRICES = {  # per 1M tokens (input, output), OpenRouter list price, Dec 2026 (check the AI models page)
    "Claude Haiku 5.5": (0.10, 0.50),
    "GPT-6 Luna": (0.10, 0.50),
    "Gemini 3.8 Flash": (0.75, 3.75),
}
# Average tokens per AI message, across a conversation (history grows, code context on coding questions).
# All three think before answering; the platform asks for low effort, ~300 hidden tokens billed as output.
THINK = 300
TOKENS = {
    "Claude Haiku 5.5": {"in": 2500, "out": 450 + THINK},
    "GPT-6 Luna": {"in": 2500, "out": 350 + THINK},
    "Gemini 3.8 Flash": {"in": 2500, "out": 400 + THINK},
}
MIX = {"Claude Haiku 5.5": 0.40, "GPT-6 Luna": 0.30, "Gemini 3.8 Flash": 0.30}

STUDENTS = 60
ACTIVE_WEEKS = 18               # teaching weeks with labs/assignments in a 6-month semester
SCENARIOS = {"Light": 10, "Expected": 25, "Heavy": 60}   # AI messages per student per active week
HEAVY_TOKEN_FACTOR = 1.4        # heavy users also have longer chats

def per_message(model, factor=1.0):
    pin, pout = PRICES[model]
    t = TOKENS[model]
    return (t["in"] * factor * pin + t["out"] * factor * pout) / 1e6

def blended(factor=1.0, mix=MIX):
    return sum(w * per_message(m, factor) for m, w in mix.items())

print("Cost per AI message:")
for m in PRICES:
    print(f"  {m:18s} ${per_message(m):.5f}  (₹{per_message(m)*USD_INR:.2f})")
print(f"  {'Blended mix':18s} ${blended():.5f}  (₹{blended()*USD_INR:.2f})\n")

def google_cloud(msgs):
    # Firestore/Functions/Hosting mostly inside the free tier at this size; see notes.
    firestore = 4 + msgs / 30000 * 2
    functions = 2 + msgs / 30000 * 1.5
    hosting_storage = 3
    artifact_registry = 6          # function images kept between deploys, ~$1/month
    backups = 1.5                  # Firestore managed daily backups + PITR, ~1 GB database
    base = firestore + functions + hosting_storage + artifact_registry + backups
    return base * (1 + GST)

rows = []
for name, per_week in SCENARIOS.items():
    msgs = STUDENTS * per_week * ACTIVE_WEEKS
    factor = HEAVY_TOKEN_FACTOR if name == "Heavy" else 1.0
    api = msgs * blended(factor)
    api_paid = api * (1 + OPENROUTER_FEE) * (1 + CARD_FX)
    gc = google_cloud(msgs)
    total = api_paid + gc
    rows.append((name, msgs, api, api_paid, gc, total))
    print(f"{name:9s} {per_week:3d} msg/student/week -> {msgs:6d} messages")
    print(f"          AI list ${api:7.2f} | AI paid (fee+fx) ${api_paid:7.2f} | Google Cloud ${gc:6.2f} | TOTAL ${total:7.2f} = ₹{total*USD_INR:,.0f}  (₹{total*USD_INR/STUDENTS:,.0f}/student)")

# Everyone picks the priciest model
msgs = STUDENTS * SCENARIOS["Expected"] * ACTIVE_WEEKS
allc = msgs * per_message("Gemini 3.8 Flash") * (1 + OPENROUTER_FEE) * (1 + CARD_FX)
print(f"\nExpected usage but everyone uses Gemini (the priciest): AI ${allc:.2f} = ₹{allc*USD_INR:,.0f}")

# Hard ceiling from the platform's own limit: 200k tokens per student per day
cap_tokens = STUDENTS * 200_000
t = TOKENS["Gemini 3.8 Flash"]; in_share = t["in"] / (t["in"] + t["out"])
cap_cost_day = cap_tokens * (in_share * 0.75 + (1 - in_share) * 3.75) / 1e6
print(f"Ceiling if all 60 students hit the 200k daily token cap on Gemini: ${cap_cost_day:.0f}/day = ₹{cap_cost_day*USD_INR:,.0f}/day")

# One mask check: 3 models x 2 arms x 8 tutor calls + 42 judge calls on a Sonnet-class model (~$3/$15)
tutor = 3 * 2 * 8 * blended()
judge = 42 * (1500 * 3 + 150 * 15) / 1e6
print(f"One mask check (3 models, 2 arms): ~${tutor + judge:.2f} = ₹{(tutor + judge) * USD_INR:,.0f}")

# What the export-based nightly backup would cost instead of managed backups
docs_avg = 750_000; nights = 180; read_price = 0.06 / 100_000
print(f"Nightly full export instead of managed backups: ~${docs_avg*nights*read_price:.0f} over the semester")

# min instance left on all semester
idle = 182*24*3600 * (0.0000025 + 0.25*0.0000025)
print(f"Chat min-instance left on 24/7 all semester: ~${idle:.0f}")
