# CHECKPOINT — <bounty-slug> (anti-regression lock)
Updated: <date time WIB>. Rule: never resubmit a version that risks lowering score, worsening the tie-breaker, or leaving the paid zone. A grinding winner replaces this checkpoint only after bench.sh proves score up or tie-breaker better with zero errors; otherwise git reset --hard back here.

## Best version
- Commit: <sha> | Submission: <id or "not submitted yet">
- Score: <score> | Tie-breaker: <size bytes / runtime> | Rank: <rank/total> | Paid cutoff: <cutoff value>
- bench.sh: PASS (grade-local + 200 fuzz + tie-breaker + zero-flag sensor) on <date>
- Closes: <deadline WIB> | Quota left: <n>
