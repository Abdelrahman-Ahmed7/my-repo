// FSRS-5 style scheduler with career-priority-aware target retention.
// Pure functions, no I/O: easy to unit test and run in a server action or edge function.

export type Rating = 1 | 2 | 3 | 4; // Again, Hard, Good, Easy
export type Priority = "high" | "medium" | "low";

export interface CardState {
  state: "new" | "review";
  stability: number | null;
  difficulty: number | null;
  reps: number;
  lapses: number;
  lastReview: Date | null;
}

export interface ScheduleResult extends CardState {
  due: Date;
  scheduledDays: number;
  elapsedDays: number;
}

// FSRS-5 default parameters
const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
  0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655,
  0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const MAX_INTERVAL = 36500;

// Important concepts are reviewed at higher target retention (shorter intervals).
export const RETENTION: Record<Priority, number> = { high: 0.92, medium: 0.9, low: 0.85 };

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const DAY = 86_400_000;

export const retrievability = (elapsedDays: number, stability: number) =>
  Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);

const initDifficulty = (g: Rating) => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);

function nextDifficulty(d: number, g: Rating) {
  const linear = d + (-W[6] * (g - 3) * (10 - d)) / 9;
  return clamp(W[7] * initDifficulty(4) + (1 - W[7]) * linear, 1, 10);
}

function recallStability(d: number, s: number, r: number, g: Rating) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return (
    s *
    (1 +
      Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) *
        (Math.exp((1 - r) * W[10]) - 1) * hard * easy)
  );
}

function forgetStability(d: number, s: number, r: number) {
  const next =
    W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
  return Math.min(next, s);
}

export function intervalDays(stability: number, desiredRetention: number) {
  const raw = (stability / FACTOR) * (Math.pow(desiredRetention, 1 / DECAY) - 1);
  return clamp(Math.round(raw), 1, MAX_INTERVAL);
}

export function schedule(
  card: CardState,
  rating: Rating,
  priority: Priority = "medium",
  now: Date = new Date()
): ScheduleResult {
  const retention = RETENTION[priority];
  let stability: number;
  let difficulty: number;
  let lapses = card.lapses;
  let elapsedDays = 0;

  if (card.state === "new" || card.stability == null || card.difficulty == null) {
    stability = W[rating - 1];
    difficulty = initDifficulty(rating);
    if (rating === 1) lapses += 1;
  } else {
    elapsedDays = card.lastReview ? Math.max(0, (now.getTime() - card.lastReview.getTime()) / DAY) : 0;
    const r = retrievability(elapsedDays, card.stability);
    difficulty = nextDifficulty(card.difficulty, rating);
    if (rating === 1) {
      stability = forgetStability(card.difficulty, card.stability, r);
      lapses += 1;
    } else {
      stability = recallStability(card.difficulty, card.stability, r, rating);
    }
  }

  // "Again" always comes back tomorrow at the latest; otherwise use the FSRS interval.
  const scheduledDays = rating === 1 ? 1 : intervalDays(stability, retention);

  return {
    state: "review",
    stability,
    difficulty,
    reps: card.reps + 1,
    lapses,
    lastReview: now,
    due: new Date(now.getTime() + scheduledDays * DAY),
    scheduledDays,
    elapsedDays,
  };
}

// Daily queue: overdue/due cards ordered by lowest retrievability first, capped so users
// are never buried. Priority breaks ties so high-priority concepts surface first.
export interface DueCard { id: string; priority: Priority; state: CardState; due: Date }

export function buildDailyQueue(cards: DueCard[], cap: number, now = new Date()) {
  const rank = { high: 0, medium: 1, low: 2 } as const;
  const scored = cards
    .filter((c) => c.due <= now)
    .map((c) => {
      const s = c.state;
      const days = s.lastReview ? (now.getTime() - s.lastReview.getTime()) / DAY : 0;
      const r = s.stability ? retrievability(days, s.stability) : 0;
      return { c, r };
    })
    .sort((a, b) => a.r - b.r || rank[a.c.priority] - rank[b.c.priority]);
  return { queue: scored.slice(0, cap).map((x) => x.c), backlog: Math.max(0, scored.length - cap) };
}

// Splits available minutes using the user's (customizable) plan, e.g. 60 -> 20/25/15.
export function planDay(minutes: number, split = { revision: 20, new: 25, practice: 15 }) {
  const total = split.revision + split.new + split.practice;
  const f = (n: number) => Math.round((minutes * n) / total);
  return { revision: f(split.revision), new: f(split.new), practice: minutes - f(split.revision) - f(split.new) };
}
