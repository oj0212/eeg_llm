"""Semester AI cost, 60 students, platform used as the main study tool for one course."""
import math
USD_INR = 95.0
OR_FEE = 0.055          # OpenRouter fee on credit purchases (card)
CARD = 0.041            # Indian card forex markup ~3.5% + 18% GST on it
STUDENTS = 60

# --- Semester shape: 26 calendar weeks, multipliers on a "normal teaching week"
WEEKS = [("Teaching weeks", 15, 1.0), ("Before mid-sem", 2, 2.0), ("Before compre", 3, 3.0), ("Exams, breaks, after compre", 6, 0.25)]
EQ_WEEKS = sum(n * m for _, n, m in WEEKS)

# --- Tokens: how the platform builds each request (functions/src/logic/prompt.ts)
SYSTEM = 250            # instructions + confidentiality line
ARM = 150               # Socratic policy for half the class (300 x 50%) + reminder
QUESTION = 250          # the assignment question text
CODE = 0.4 * 700        # 40% of messages on coding questions, ~700-token programs
USER = 150              # student's message: short questions mixed with pasted PYQs
REPLY = 550             # visible answer (explanations of PYQs run long)
HISTORY_CAP = 6300      # 24,000 characters of history kept, about 6,300 tokens
MATERIALS = 0           # course material in context; 0 today (no study mode yet)
MEAN_CONV = 7           # messages per conversation (measured 5.6 in a 309-student course)
THINK = {"Claude Haiku 5.5": 400, "GPT-6 Luna": 400, "Gemini 3.8 Flash": 600}
PRICE = {"Claude Haiku 5.5": (0.10, 0.50), "GPT-6 Luna": (0.10, 0.50), "Gemini 3.8 Flash": (0.75, 3.75)}
MIX = {"Claude Haiku 5.5": 0.4, "GPT-6 Luna": 0.3, "Gemini 3.8 Flash": 0.3}

def avg_input(materials=MATERIALS, mean_conv=MEAN_CONV):
    base = SYSTEM + ARM + QUESTION + CODE + USER + materials
    per_turn = USER + REPLY
    # geometric conversation lengths with this mean; average over all messages
    p = 1 / mean_conv
    tot_msgs = tot_in = 0.0
    for L in range(1, 200):
        w = p * (1 - p) ** (L - 1)
        for k in range(1, L + 1):
            tot_msgs += w; tot_in += w * (base + min(per_turn * (k - 1), HISTORY_CAP))
    return tot_in / tot_msgs

def per_message(model, inp):
    pi, po = PRICE[model]
    return (inp * pi + (REPLY + THINK[model]) * po) / 1e6

if __name__ == "__main__":
    inp = avg_input()
    print(f"Equivalent normal weeks per semester: {EQ_WEEKS}")
    print(f"Average input tokens per message: {inp:.0f}  (base {SYSTEM+ARM+QUESTION+CODE+USER:.0f} + history)")
    for m in PRICE:
        c = per_message(m, inp); print(f"  {m:17s} in {inp:.0f} out {REPLY+THINK[m]}  ${c:.5f}  ₹{c*USD_INR:.3f}")
    blend = sum(w * per_message(m, inp) for m, w in MIX.items())
    print(f"  Blended 40/30/30   ${blend:.5f}  ₹{blend*USD_INR:.3f}")
    for label, mats in [("Today (assignment and PYQ chats)", 0), ("With a study mode that adds 2,000 tokens of slides", 2000)]:
        i = avg_input(mats); b = sum(w * per_message(m, i) for m, w in MIX.items()); g = per_message("Gemini 3.8 Flash", i)
        print(f"\n{label}: input {i:.0f} tokens, ₹{b*USD_INR:.3f}/msg blended")
        for wk in (30, 60, 120):
            msgs = STUDENTS * wk * EQ_WEEKS
            ai = msgs * b * (1 + OR_FEE) * (1 + CARD); allg = msgs * g * (1 + OR_FEE) * (1 + CARD)
            print(f"  {wk:3d}/wk: {msgs:8,.0f} msgs  AI ₹{ai*USD_INR:9,.0f}  (${ai:7.0f})  per student ₹{ai*USD_INR/STUDENTS:6,.0f}  | all-Gemini ₹{allg*USD_INR:9,.0f}")
    # Peak day load for daily cap
    for wk in (30, 60, 120):
        day = wk * 3.0 / 7 * 3   # compre week, a heavy student at 3x the class mean
        print(f"heavy student, compre week, class mean {wk}/wk: {day:.0f} msgs/day x {inp+REPLY+500:.0f} = {day*(inp+REPLY+500):,.0f} tokens/day")
