import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { METRICS_QUERIES } from "../../lib/metrics-queries";
import { MemoryDetailsStore, Metrics, type DetailsStore } from "./metrics";
import { ApiError } from "./service";

const PID = "player-aaaaaaaaaaaaaaaa";
const AT = 1_790_000_000_000;
const CLIENT = { br: "Chrome", os: "Mac", ret: false };

const MATCH = {
  t: "match", ...CLIENT, lang: "en", at: AT, dur: 95.2, pace: 4.1, peak: 6.3, wpm: 49.2, acc: 0.9, words: 40, letters: 210, wrong: 4,
  missed: ["quizás", "rhythm"], mid: "abc123", n: 0, kind: "public", end: "won", bd: 30, ba: 2, sf: 10, sh: 6, sd: 4, lives: 1,
  attacks: [{ i: 0, w: "house", t: 3.2, o: "hit" }], wait: 4200, howto: "skipped", rtt: 40, invalid: 0, near: 1,
};
const PRACTICE = {
  t: "practice", ...CLIENT, lang: "es", at: AT, dur: 60, pace: 3, peak: 4, wpm: 36, acc: null, words: 20, letters: 90, wrong: 0,
  missed: [], rid: "run42", active: 50, calib: 3.2, start: 12, level: 40,
};
const P2P = {
  t: "p2p", ...CLIENT, mid: "abc123", kind: "public", role: "host", ok: false, fail: "iceFailed", pair: null, ms: null, gather: 300,
  ice: [{ s: "checking", ms: 400 }, { s: "failed", ms: 9000 }], cand: { lh: 2, ls: 1, lr: 0, rh: 1, rs: 0, rr: 0 },
};

function setup(store: DetailsStore = new MemoryDetailsStore(), sampleRate = 1, random = () => 0) {
  const lines: Record<string, unknown>[] = [];
  const metrics = new Metrics({ store, log: (l) => lines.push(l), sampleRate, random });
  return { metrics, lines, store };
}

describe("a Match report", () => {
  it("is logged without the attack list and kept in the history with it", async () => {
    const { metrics, lines, store } = setup();
    await metrics.report(PID, MATCH, "CO");
    expect(lines).toEqual([expect.objectContaining({ t: "match", v: 1, pid: PID, cc: "CO", mid: "abc123", end: "won" })]);
    expect(lines[0]).not.toHaveProperty("attacks");
    const items = [...(store as MemoryDetailsStore).items.values()];
    expect(items).toEqual([expect.objectContaining({ pid: PID, sk: `${AT}#abc123#0`, attacks: MATCH.attacks })]);
  });

  it("a retry with the same body is logged once", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, MATCH);
    await metrics.report(PID, MATCH);
    expect(lines).toHaveLength(1);
  });

  it("a Rematch is its own Match", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, MATCH);
    await metrics.report(PID, { ...MATCH, n: 1 });
    expect(lines).toHaveLength(2);
  });

  it("over the free capacity: still logged, marked dropped", async () => {
    const { metrics, lines } = setup({ put: async () => "throttled" });
    await metrics.report(PID, MATCH);
    expect(lines[0]).toMatchObject({ dropped: true });
  });

  it("an unknown or odd country is left out", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, MATCH, "XX1");
    expect(lines[0].cc).toBeNull();
  });
});

describe("the sound snapshot", () => {
  const SOUND = { mute: true, vol: 0.55, fx: 0.3, mus: 0, kc: false };

  it("is logged on Match and Practice lines, its on/off fields as 1/0 so queries can count them", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, { ...MATCH, ...SOUND });
    await metrics.report(PID, { ...PRACTICE, ...SOUND });
    for (const line of lines) expect(line).toMatchObject({ mute: 1, vol: 0.55, fx: 0.3, mus: 0, kc: 0 });
  });

  it("a record from a tab on the old build (no snapshot) is still taken, the fields null", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, MATCH);
    expect(lines[0]).toMatchObject({ mute: null, vol: null, fx: null, mus: null, kc: null });
  });

  it("a volume outside 0..1 or a non-boolean switch is refused", async () => {
    const { metrics } = setup();
    await expect(metrics.report(PID, { ...PRACTICE, ...SOUND, vol: 1.5 })).rejects.toBeInstanceOf(ApiError);
    await expect(metrics.report(PID, { ...PRACTICE, ...SOUND, kc: "yes" })).rejects.toBeInstanceOf(ApiError);
  });
});

describe("the power-ups of a Match", () => {
  it("are logged and kept in the history: how many I won, and the ones I used, in order", async () => {
    const { metrics, lines, store } = setup();
    await metrics.report(PID, { ...MATCH, pw: 3, pu: ["rocket", "bigbang", "rocket"] });
    expect(lines[0]).toMatchObject({ pw: 3, pu: ["rocket", "bigbang", "rocket"] });
    const [item] = [...(store as MemoryDetailsStore).items.values()];
    expect(item).toMatchObject({ pw: 3, pu: ["rocket", "bigbang", "rocket"] });
  });

  it("a Match without any says so: 0 and an empty list, not null", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, { ...MATCH, pw: 0, pu: [] });
    expect(lines[0]).toMatchObject({ pw: 0, pu: [] });
  });

  it("a record from a tab on the old build (no power-ups) is still taken, the fields null", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, MATCH);
    expect(lines[0]).toMatchObject({ pw: null, pu: null });
  });

  it("every power-up the game has is accepted (read from the game's source: its code can't be imported here)", async () => {
    const source = readFileSync(new URL("../../../src/powerups/types.ts", import.meta.url), "utf8");
    const ids = [...(/POWER_UP_IDS = \[([^\]]*)\]/.exec(source)?.[1] ?? "").matchAll(/['"](\w+)['"]/g)].map((m) => m[1]);
    expect(ids).toHaveLength(13);
    const { metrics, lines } = setup();
    await metrics.report(PID, { ...MATCH, pw: ids.length, pu: ids });
    expect(lines[0]).toMatchObject({ pu: ids });
  });
});

describe("the kind of a Practice run", () => {
  const VERSUS_COMPUTER = { ...PRACTICE, run: "powerUps", won: true, wq: true, pw: 2, pu: ["ink", "rocket"] };

  it("with power-ups: whether the player beat the computer, had a search open, and the power-ups", async () => {
    const { metrics, lines, store } = setup();
    await metrics.report(PID, VERSUS_COMPUTER);
    const expected = { t: "practice", run: "powerUps", won: 1, wq: 1, pw: 2, pu: ["ink", "rocket"] };
    expect(lines[0]).toMatchObject(expected);
    expect([...(store as MemoryDetailsStore).items.values()][0]).toMatchObject(expected);
  });

  it("Classic, or a run left before its end: nobody won, which is not a loss", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, { ...PRACTICE, run: "classic", won: null, wq: false, pw: null, pu: null });
    expect(lines[0]).toMatchObject({ run: "classic", won: null, wq: 0, pw: null, pu: null });
  });

  it("a record from a tab on the old build is still taken, the fields null", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, PRACTICE);
    expect(lines[0]).toMatchObject({ run: null, won: null, wq: null, pw: null, pu: null });
  });

  it.each([
    ["an unknown kind", { run: "ranked" }],
    ["a result that isn't yes or no", { won: "won" }],
    ["a power-up that doesn't exist", { pu: ["banana"] }],
    ["more than 40 power-ups used", { pu: Array(41).fill("ink") }],
  ])("refuses %s", async (_, change) => {
    const { metrics } = setup();
    await expect(metrics.report(PID, { ...VERSUS_COMPUTER, ...change })).rejects.toBeInstanceOf(ApiError);
  });
});

describe("the saved queries", () => {
  const queries = Object.entries(METRICS_QUERIES);
  const filterOf = (query: string) => query.split("\n")[0];

  it("the ones about power-ups, Lives and endings read Matches only, never Practice", () => {
    const aboutMatches = queries.filter(([, q]) => /\b(pu|pw|end|lives)\b/.test(q));
    expect(aboutMatches.length).toBeGreaterThan(0);
    for (const [, q] of aboutMatches) {
      expect(filterOf(q)).toContain('t = "match"');
      expect(filterOf(q)).not.toContain("practice");
    }
  });

  it("one counts Practice by kind, and none of its columns hides a field of the record", () => {
    const query = METRICS_QUERIES["Practice kinds per day"];
    expect(filterOf(query)).toBe('filter t = "practice"');
    const columns = [...query.matchAll(/ as (\w+)/g)].map((m) => m[1]);
    for (const field of ["run", "won", "wq", "pw", "pu"]) expect(columns).not.toContain(field);
  });
});

describe("the other records", () => {
  it("Practice goes to the log and the history", async () => {
    const { metrics, lines, store } = setup();
    await metrics.report(PID, PRACTICE);
    expect(lines[0]).toMatchObject({ t: "practice", rid: "run42", acc: null });
    expect([...(store as MemoryDetailsStore).items.keys()]).toEqual([`${PID}|${AT}#run42`]);
  });

  it("connection attempts, Matchmaking give-ups and Rematch outcomes are log only", async () => {
    const { metrics, lines, store } = setup();
    await metrics.report(PID, P2P);
    await metrics.report(PID, { t: "mm", ...CLIENT, kind: "public", lang: "en", wait: 30_000, why: "left" });
    await metrics.report(PID, { t: "rematch", ...CLIENT, mid: "abc123", kind: "public", n: 0, out: "declined" });
    expect(lines.map((l) => l.t)).toEqual(["p2p", "mm", "rematch"]);
    expect((store as MemoryDetailsStore).items.size).toBe(0);
  });

  it("booleans are logged as 0/1 and a success has fail \"none\" (Logs Insights sums and compares them)", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, { ...P2P, ok: true, fail: null, pair: "srflx", ms: 800, ret: true });
    expect(lines[0]).toMatchObject({ ok: 1, ret: 1, fail: "none" });
  });

  it("unknown fields are dropped", async () => {
    const { metrics, lines } = setup();
    await metrics.report(PID, { ...P2P, ip: "1.2.3.4", userAgent: "Mozilla/5.0 ..." });
    expect(lines[0]).not.toHaveProperty("ip");
    expect(lines[0]).not.toHaveProperty("userAgent");
  });
});

describe("validation", () => {
  const bad: Array<[string, unknown]> = [
    ["no record", undefined],
    ["an unknown type", { ...MATCH, t: "cheat" }],
    ["a prototype key as type", { ...MATCH, t: "constructor" }],
    ["a missing field", { ...MATCH, end: undefined }],
    ["an unknown ending", { ...MATCH, end: "draw" }],
    ["a negative count", { ...MATCH, words: -1 }],
    ["a non-number Pace", { ...MATCH, pace: "fast" }],
    ["too many missed words", { ...MATCH, missed: Array(11).fill("word") }],
    ["a missed word with odd characters", { ...MATCH, missed: ["<script>"] }],
    ["too many attacks", { ...MATCH, attacks: Array(121).fill(MATCH.attacks[0]) }],
    ["a power-up that doesn't exist", { ...MATCH, pw: 1, pu: ["banana"] }],
    ["a prototype key as power-up", { ...MATCH, pw: 1, pu: ["constructor"] }],
    ["more than 40 power-ups used", { ...MATCH, pw: 41, pu: Array(41).fill("ink") }],
    ["power-ups used that aren't a list", { ...MATCH, pw: 1, pu: "ink" }],
    ["a fraction of a power-up won", { ...MATCH, pw: 1.5, pu: [] }],
    ["a bad match id", { ...MATCH, mid: "NOPE!" }],
    ["an accuracy above 1", { ...MATCH, acc: 1.5 }],
    ["a time in the distant past", { ...MATCH, at: 5 }],
    ["an odd browser name", { ...P2P, br: "Mozilla/5.0 (X11)" }],
    ["a bad ICE state", { ...P2P, ice: [{ s: "Failed!", ms: 1 }] }],
  ];
  it.each(bad)("rejects %s", async (_, record) => {
    const { metrics, lines } = setup();
    await expect(metrics.report(PID, record)).rejects.toEqual(new ApiError(400, "invalid"));
    expect(lines).toHaveLength(0);
  });
});

describe("sampling (the kill switch)", () => {
  it("rate 0 drops everything, but still checks the record", async () => {
    const { metrics, lines } = setup(undefined, 0);
    await metrics.report(PID, MATCH);
    expect(lines).toHaveLength(0);
    await expect(metrics.report(PID, { t: "x" })).rejects.toBeInstanceOf(ApiError);
  });

  it("a sampled line carries its weight", async () => {
    const kept = setup(undefined, 0.25, () => 0.1);
    await kept.metrics.report(PID, P2P);
    expect(kept.lines[0]).toMatchObject({ w: 4 });
    const dropped = setup(undefined, 0.25, () => 0.5);
    await dropped.metrics.report(PID, P2P);
    expect(dropped.lines).toHaveLength(0);
  });
});
