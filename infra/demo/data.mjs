// Who and what the demo starts with. Everything here is made up.
export const DOMAIN = "pilani.bits-pilani.ac.in";
export const COURSE = { id: "ca", title: "Computer Architecture", term: "2026-27 Semester 2" };

export const STAFF = [
  { email: `prof.gandhi@${DOMAIN}`, name: "Prof. S. R. Gandhi", role: "admin" },
  { email: `ojaswi.prakash@${DOMAIN}`, name: "Ojaswi Prakash", role: "admin" },
  { email: `meera.ta@${DOMAIN}`, name: "Meera Iyer", role: "ta" },
];

const names = ["Aarav Sharma", "Diya Patel", "Kabir Singh", "Ananya Rao", "Rohan Mehta", "Isha Kulkarni", "Vihaan Gupta", "Sara Thomas"];
export const STUDENTS = names.map((name, i) => ({
  email: `f2023${String(101 + i).padStart(4, "0")}@${DOMAIN}`,
  name,
  bitsId: `2023A7PS${String(101 + i).padStart(4, "0")}P`,
  section: i % 2 === 0 ? "P1" : "P2",
  role: "student",
}));

/** The accounts offered on the demo sign-in screen. */
export const DEMO_LOGINS = [...STAFF, ...STUDENTS.slice(0, 3)];

export const MATERIALS = [
  { id: "m-lec1", kind: "slides", week: 1, title: "Lecture 1: Performance and the iron law", lines: ["CPU time = instructions x CPI x clock period", "Amdahl's law and speedup", "Benchmarks: SPEC CPU"] },
  {
    id: "m-lec2",
    kind: "slides",
    week: 2,
    title: "Lecture 2: Pipelining",
    pages: [
      ["The 5-stage MIPS pipeline: IF ID EX MEM WB", "One instruction enters each cycle", "Ideal CPI = 1"],
      ["Structural, data and control hazards", "A hazard stops the next instruction from starting on time"],
      ["Data hazards: read after write (RAW)", "add $t0, $s1, $s2 then sub $t2, $t0, $s3", "sub needs $t0 before add writes it back"],
      ["Forwarding and the load-use stall", "Forwarding passes a result from EX/MEM straight to EX", "A load's value is ready only after MEM: one bubble"],
    ],
  },
  { id: "m-tut1", kind: "tut", week: 1, title: "Tutorial 1: CPI and speedup", lines: ["1. A program runs 2e9 instructions at CPI 1.5 on a 2 GHz clock...", "2. Apply Amdahl's law when 40% of time is sped up 4x."] },
  { id: "m-lab1", kind: "lab", week: 2, title: "Lab sheet 1: Pipeline hazards", lines: ["Write a hazard detector for a list of MIPS instructions.", "Use the AI assistant to check your reasoning, not to write the code."] },
  {
    id: "m-pyq1",
    kind: "pyq",
    title: "Mid-sem 2025-26: Pipelining questions",
    pages: [
      ["Q1 (4 marks). A 5-stage pipeline runs 100 instructions.", "How many cycles does it take with no hazards?"],
      ["Q2 (6 marks). lw $t0, 0($s0) is followed by add $t1, $t0, $t2.", "With forwarding, how many stall cycles are needed? Explain."],
    ],
  },
];

const H = 3600_000;
const D = 24 * H;

export function assignments(t) {
  return [
    {
      id: "lab1",
      doc: { title: "Lab 1: Pipeline hazards", status: "published", window: { availableFrom: t - 2 * D, dueAt: t + 5 * D }, permissions: {}, maxSubmissions: 3 },
      questions: [
        {
          id: "q1",
          doc: {
            type: "code",
            language: "python",
            title: "Count RAW hazards",
            prompt:
              "Each instruction is a tuple `(dest, src1, src2)`. Write `count_raw(instrs)` that returns how many instructions read a register written by **either of the two previous** instructions.\n\n```python\nprint(count_raw([('t0','s1','s2'), ('t1','t0','s3'), ('t2','t1','t0')]))  # 2\n```",
            starterCode: "def count_raw(instrs):\n    # your code here\n    return 0\n\n\nprint(count_raw([('t0','s1','s2'), ('t1','t0','s3'), ('t2','t1','t0')]))\n",
            points: 6,
            order: 0,
            permissions: { llmContextCode: "allow" },
          },
        },
        {
          id: "q2",
          doc: { type: "mcq", title: "Forwarding", prompt: "`lw $t0, 0($s1)` is followed by `add $t1, $t0, $t2`. With full forwarding, how many stall cycles are still needed?", options: ["0", "1", "2", "3"], points: 2, order: 1, permissions: {} },
          secret: { correctOption: 1 },
        },
        {
          id: "q3",
          doc: { type: "paragraph", title: "Why the stall remains", prompt: "In two or three sentences, explain why forwarding cannot remove the load-use stall.", maxWords: 120, points: 2, order: 2, permissions: {} },
        },
      ],
    },
    {
      id: "lab2",
      doc: { title: "Lab 2: Caches (in the lab)", status: "published", window: { availableFrom: t - H, dueAt: t + 4 * H }, permissions: { accessMode: "lab_code" }, maxSubmissions: 1 },
      questions: [
        {
          id: "q1",
          doc: {
            type: "code",
            language: "python",
            title: "Direct-mapped cache",
            prompt: "Simulate a direct-mapped cache with 8 lines of 16 bytes. Print the hit rate for the address trace below.",
            starterCode: "trace = [0, 4, 16, 132, 232, 160, 1024, 30, 140, 3100, 180, 2180]\n\n# print the hit rate as a fraction, e.g. 0.25\n",
            points: 5,
            order: 0,
            permissions: {},
          },
        },
      ],
    },
    {
      id: "quiz1",
      doc: { title: "Quiz 1: Performance (closed book)", status: "published", window: { availableFrom: t - 3 * D, dueAt: t + 2 * H }, permissions: { llmEnabled: "deny", materialsVisible: { mode: "none" } }, maxSubmissions: 1 },
      questions: [
        { id: "q1", doc: { type: "mcq", title: "", prompt: "Which change always reduces CPU time, all else equal?", options: ["Higher CPI", "More instructions", "Higher clock rate", "Longer pipeline"], points: 1, order: 0, permissions: {} }, secret: { correctOption: 2 } },
        { id: "q2", doc: { type: "mcq", title: "", prompt: "If 50% of a program is sped up 2x, the overall speedup is:", options: ["1.33x", "1.5x", "2x", "4x"], points: 1, order: 1, permissions: {} }, secret: { correctOption: 0 } },
      ],
    },
    {
      id: "asg2",
      doc: { title: "Assignment 2: Branch prediction", status: "published", window: { availableFrom: t + 4 * D, dueAt: t + 11 * D }, permissions: {}, maxSubmissions: null },
      questions: [
        { id: "q1", doc: { type: "paragraph", title: "Two-bit predictor", prompt: "Explain how a 2-bit saturating counter predicts a loop branch.", points: 4, order: 0, permissions: {} } },
      ],
    },
  ];
}

/**
 * A live experiment in the demo: on Lab 1, half the class (seeded, balanced) gets a Socratic
 * tutor on every model, the other half normal behaviour. Students cannot tell which they have;
 * staff who manage experiments see the arm on each chat. The instructions are passed in from the
 * shared package so the demo always uses the real template.
 */
export function experiment(socraticInstructions) {
  return {
    name: "Socratic pilot (Lab 1)",
    arms: [
      { id: "control", label: "Normal", instructions: "" },
      { id: "socratic", label: "Socratic", instructions: socraticInstructions },
    ],
    targetModels: ["claude", "gpt", "gemini"],
    assignments: ["lab1"],
    stratifyBy: "none",
    crossover: {},
    seed: "demo-2027",
  };
}
