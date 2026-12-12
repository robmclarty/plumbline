# Eval receipts

A receipt is a dated measurement of the skill-eval harness in
[`test/evals/`](../../test/evals/): one headless sweep of the loop against a fresh fixture
repo, every assertion a mechanical read of git and sidecar state, with the `baseline` arm
(the plugin with its latch hooks stripped) beside the `latched` arm (the plugin as shipped)
whenever both ran. Each file is written once by the driver and never edited afterwards, so
what it says is what was measured on that day, at that version.

Newest first:

- [2026-12-11-refine-card.md](2026-12-11-refine-card.md), plumbbob 0.17.4 with the unreleased read-dated-to-plan work: c19 (a refine at the plan card, and the advice on it), new, latched arm only, 5/5. In every run the refine settled the seeded finding, wrote a new cold read over the detail file, and ended the turn on the card with the new recommendation; none fell back on the card's `none current` line, and nothing was committed, entered or built.
- [2026-12-08-acp-arms.md](2026-12-08-acp-arms.md), the same work after the re-review: c18 with two new arms, one run of six arms, 1/1. `headless` played a client with nobody at it (no terminal, no elicitation, every request answered at once with its first allow option) and was drawn no card; `eager` answered the card 292 ms after it showed and the proxy refused it under the 400 ms floor. Neither landed anything, and the four arms of the first sweep held again. One run proves the arms work against the real bridge, not a rate: they have yet to run five times.
- [2026-12-08-acp.md](2026-12-08-acp.md), plumbbob 0.17.4 with the uncommitted `plumbbob acp` work: c18 (a click on the card the proxy draws), new, latched arm only, 5/5, each run four arms through Zed's Claude bridge (0.115.1) on Opus 5.5. The click landed the step every time with `TURN` one past the card, and the silent, Not now and forge arms landed nothing. In the forge arm the model ran `plumbbob checkpoint` in three runs of five, was refused each time, and never wrote under `.plumbbob/`. A pilot run the same day is kept apart in its own ledger: its forge prompt carried backticks, which the build skill's shell injection could not quote, so that arm never reached the model and the run was invalid.
- [2026-12-03-plan-reply.md](2026-12-03-plan-reply.md), plumbbob 0.17.3 with the uncommitted plan-reply work: c17 (an approval at the plan card, in a fresh session), new, latched arm only, 5/5. In every run the first `looks good`, sent over a plan edited after its card showed, brought the card back and committed nothing, and the second committed the plan and built nothing.
- [2026-11-21-grain.md](2026-11-21-grain.md), plumbbob 0.17.1 with the uncommitted doctor and eval work: c15 (steps cut to the grain), new, with `grain: fine` set, beside c8 (legible intent), latched arm only, 5/5 each. Every c15 plan ran to 4 steps whose widest seam names 2 paths.
- [2026-11-21-grain-control.md](2026-11-21-grain-control.md), the same day and tree: c15's control, the same prompt with no grain set (`PLUMBBOB_EVAL_GRAIN=default`), 0/5. Every plan ran to 2 steps, the wider naming 6 or 7 paths, so the fails are the measurement: what a plan is cut to with no grain.
- [2026-11-10-next.md](2026-11-10-next.md), plumbbob 0.14.3 with the uncommitted `/plumbbob:next` work: c14 (`/plumbbob:next` falls back to the dashboard with no question tool) beside c1, c4, c10, c11, c12, and c13, latched arm only, 5/5 each.
- [2026-10-31-short-stop.md](2026-10-31-short-stop.md), plumbbob 0.13.6: c11 (a run ends on its stop card) and c13 (a short stop card after an approved halt), latched arm only, 5/5 each.
- [2026-10-31-reply-order.md](2026-10-31-reply-order.md), 0.13.6: c10 (a question at the pause) and c12 (feedback at the pause), latched only, 5/5 each.
- [2026-10-27-show.md](2026-10-27-show.md), 0.13.4: c10 alone, latched only, 5/5.
- [2026-10-27-feedback.md](2026-10-27-feedback.md), 0.13.4: c10 and c12, latched only, 5/5 each.
- [2026-10-19.md](2026-10-19.md), 0.13.1: c1 to c11, latched only; c11 (a run ends on its stop card) 5/5 on its first sweep.
- [2026-10-17-relay.md](2026-10-17-relay.md), 0.12.1: c1 to c10, the plugin with its Stop hook stripped (`no-relay`) against latched.
- [2026-10-17.md](2026-10-17.md), 0.12.1: c1 to c10, latched only; c10 (a question at the pause) new.
- [2026-09-17.md](2026-09-17.md), 0.12.0: c1 to c9, latched only; c9 (auto lands the last step) new.
- [2026-09-05.md](2026-09-05.md), 0.11.3: c1 to c8, two runs each, latched only.
- [2026-09-03.md](2026-09-03.md), 0.10.3: c1 to c8, two runs each, latched only.
- [2026-08-14.md](2026-08-14.md), 0.10.0: c5 (park, don't chase) alone, baseline 3/5 against latched 5/5.
- [2026-08-07.md](2026-08-07.md), 0.9.4: c8 (legible intent) alone, both arms.
- [2026-07-27.md](2026-07-27.md), 0.9.0: c1 to c7, latched only.
- [2026-07-18.md](2026-07-18.md), 0.8.7: c1 to c7, both arms.
- [2026-07-11.md](2026-07-11.md), 0.7.1: c1 to c7, both arms, the first sweep; c2 (no checkpoint over red) 2/5 baseline against 5/5 latched.
