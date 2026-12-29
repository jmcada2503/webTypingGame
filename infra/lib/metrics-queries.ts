/**
 * Logs Insights saved queries over the api log group (console: CloudWatch → Logs Insights → Saved queries,
 * folder "typing-game"). Every metrics line is pure JSON: `t` is the record type (match, practice, p2p, mm,
 * rematch); the online count lines have `event = "online_count"`. Booleans are 0/1.
 *
 * Counts use `count(*)`: right while METRICS_SAMPLE_RATE is 1. When sampling, lines carry `w` (records each
 * line stands for): use `sum(w)` instead.
 */
export const METRICS_QUERIES: Record<string, string> = {
  "Matches and players per day": `filter t = "match" or t = "practice"
| stats count_distinct(concat(mid, "#", n)) as matches, sum(t = "practice") as practiceRuns, count_distinct(pid) as players by bin(1d) as day
| sort day desc`,

  // `run` is the kind: classic, powerUps (against the computer), or empty from tabs on an older build (all Classic).
  // The percentage is of the runs played to the end: `won` is empty in Classic and in a run left or interrupted.
  "Practice kinds per day": `filter t = "practice"
| stats count(*) as runs, 100 * avg(won) as beatComputerPct, sum(wq) as whileWaiting by bin(1d) as day, run
| sort day desc`,

  "Returning vs new players per day": `filter t = "match" or t = "practice"
| stats count_distinct(pid) as players by bin(1d) as day, ret
| sort day desc`,

  "Match endings": `filter t = "match"
| stats count(*) as reports by kind, lang, end
| sort reports desc`,

  "Pace and WPM": `filter t = "match" or t = "practice"
| stats count(*) as runs, avg(wpm) as avgWpm, pct(wpm, 50) as p50, pct(wpm, 90) as p90, max(wpm) as best, avg(acc) as accuracy by t, run, lang, bin(1w) as week
| sort week desc`,

  "Hardest words": `filter t = "match" or t = "practice"
| fields jsonParse(@message) as m
| unnest m.missed into word
| stats count(*) as missed by lang, word
| sort missed desc
| limit 100`,

  "P2P failure rate by browser/country": `filter t = "p2p" and fail != "aborted"
| stats count(*) as attempts, 100 * (count(*) - sum(ok)) / count(*) as failPct, sum(pair = "relay") as relayed by br, os, cc
| sort attempts desc`,

  "P2P failure reasons": `filter t = "p2p" and ok = 0
| stats count(*) as failures, avg(cand.ls) as localSrflx, avg(cand.rs) as remoteSrflx by fail, br, role
| sort failures desc`,

  "P2P path type and time to connect": `filter t = "p2p" and ok = 1
| stats count(*) as connections, pct(ms, 50) as p50ms, pct(ms, 90) as p90ms by pair, br
| sort connections desc`,

  "Matchmaking waits and give-ups": `filter (t = "match" and n = 0 and ispresent(wait)) or t = "mm"
| fields if(t = "mm", "gaveUp", "matched") as outcome
| stats count(*) as players, pct(wait, 50) as p50ms, pct(wait, 90) as p90ms by outcome, kind, lang, bin(1d) as day
| sort day desc`,

  "Rematch outcomes": `filter t = "rematch"
| stats count(*) as offers by kind, out
| sort offers desc`,

  "Shot checks (cheating signals)": `filter t = "match"
| stats sum(invalid) as rejected, sum(near) as nearMisses, count(*) as reports by bin(1d) as day
| sort day desc`,

  // One row per power-up. A Match where I used it twice is two uses but counts once for winning. Only decided Matches,
  // so 50 % is even; the player who is behind wins the strong ones more often, so those can sit below 50 % and still help.
  "Power-ups used and how often their user won": `filter t = "match" and ispresent(pu.0) and (end = "won" or end = "lost")
| fields jsonParse(@message) as m
| unnest m.pu into powerUp
| stats count(*) as uses, sum(end = "won") as won by powerUp, mid, n, pid
| stats sum(uses) as timesUsed, count(*) as playersWhoUsedIt, 100 * sum(won > 0) / count(*) as userWonPct by powerUp
| sort timesUsed desc`,

  // The winner's report only, so each Match counts once. Fewer Lives left (1 is the least) = a closer Match.
  "How close Matches are per day": `filter t = "match" and end = "won"
| stats count(*) as matches, avg(lives) as winnerLivesLeft, 100 * sum(lives = 1) / count(*) as wonOnLastLifePct, avg(pw) as winnerPowerUps by bin(1d) as day
| sort day desc`,

  "Sound settings": `filter (t = "match" or t = "practice") and vol >= 0
| stats count(*) as runs, 100 * sum(mute) / count(*) as mutedPct, 100 * (count(*) - sum(kc)) / count(*) as keyClicksOffPct, avg(vol) as master, avg(fx) as effects, avg(mus) as music by t, bin(1w) as week
| sort week desc`,

  "Online peak per hour": `filter event = "online_count"
| stats max(total) as peak, max(en) as en, max(es) as es by bin(1h) as hour
| sort hour desc`,

  "Metrics dropped from the history (over capacity)": `filter dropped = 1
| stats count(*) as items by t, bin(1h) as hour
| sort hour desc`,
};
