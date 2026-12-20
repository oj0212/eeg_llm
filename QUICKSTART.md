# Try the platform on your computer

One command runs the whole platform locally: sign-in, the course, assignments with the code editor and AI assistant, grading, chat review, experiments. It uses Firebase's local emulators, so nothing is deployed and no Firebase project is needed. Stop it with Ctrl+C; everything resets.

## You need (once)

| | Check | Get it |
|---|---|---|
| Node.js 20 or newer | `node -v` | https://nodejs.org (LTS) |
| pnpm | `pnpm -v` | `npm install -g pnpm` |
| Java 21 (the Firebase emulators run on it) | `java -version` | https://adoptium.net (Temurin 21) |

## Run it

```
unzip cndl-course-platform.zip
cd cndl-course-platform
pnpm install
pnpm demo
```

The first run takes a few minutes (it builds the app and downloads the emulators). When you see

```
CNDL Courses demo is running at  http://127.0.0.1:5173
```

open that address in Chrome, Edge, Firefox or Safari.

## Sign in

The sign-in page lists demo accounts. Click one:

| Account | Role | What to try |
|---|---|---|
| Prof. S. R. Gandhi, Ojaswi Prakash | Admin | Admin home, grading Lab 1, chat review with code replay, experiments, roster, materials, exports |
| Meera Iyer | Teaching assistant | The same tools, limited by the powers set on the Staff page |
| Aarav Sharma, Diya Patel, Kabir Singh | Students | Lab 1 with the code editor and AI assistant, Quiz 1 grades, materials |

To be a student and the professor at the same time, use a second browser or a private window.

The demo already has a class in it: five students signed in, worked on Lab 1 with the AI assistant (four submitted), and took Quiz 1, whose grades are released. Lab 2 is locked by a lab code (find it under Admin > Assignments > Lab 2 > Access code). Assignment 2 opens in a few days.

## AI answers

By default the AI answers come from a free stand-in model, so you can test without any cost. To use the real Claude, GPT and Gemini models, start the demo with your OpenRouter key:

```
OPENROUTER_API_KEY=sk-or-... pnpm demo           # Mac / Linux
$env:OPENROUTER_API_KEY="sk-or-..."; pnpm demo   # Windows PowerShell
```

Each real message costs well under a rupee (see `docs/COSTS.md`).

## Things worth testing

- **Search:** press Ctrl+K (Cmd+K on a Mac) anywhere.
- **Theme:** click your name at the bottom left for light, dark or system.
- **Code:** in Lab 1, run Python, try `input()` with the stdin box, and an infinite loop (it stops after 10 seconds).
- **AI rules:** Quiz 1 has the AI assistant and materials turned off; Lab 1 sends the student's code to the model.
- **Lab code:** as a student, open Lab 2; as the professor, show its access code and type it in.
- **Publishing:** upload a PDF as the professor; students get a notification.
- **Grading:** grade Lab 1 by question, release, and see the grade as the student.
- **Experiments:** draft one, allocate students, activate; students' chats with the chosen model then follow the hidden instructions.

The yellow box on the staff home page (integrity check not run, backups off) is expected in the demo: those are nightly jobs of a real deployment.

## If something goes wrong

- **"Java is needed"**: install Java 21 and open a new terminal.
- **Port already in use**: another program uses 5173, 8080, 9099, 5001 or 9199. Close it, or restart the computer.
- **Faster restart**: `pnpm demo --no-build` skips rebuilding when you have not changed the code.

To put the platform on a real Firebase project for a course, follow the README's setup steps and `docs/RUNBOOK.md`.
