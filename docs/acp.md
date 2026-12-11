# Driving a build from Zed: `plumbbob acp`

In Claude Code a pause ends the turn on a card, and you answer it by typing `looks good`.
In Zed the same card can carry buttons beneath it. `plumbbob acp` is what draws them: a
small proxy that Zed runs as its agent, which runs Claude's own ACP bridge behind it and
passes every message between the two. The skills, the hooks and the approval latch work
as they do in any Claude session, because it *is* a Claude session; the proxy adds the
buttons and one refusal, and nothing else. Every flag and exit code is in
[`cli-reference.md`](cli-reference.md#acp); this page is the guide.

It is a spike, built on 2026-12-08. The buttons work, the tests that hold them pass, and
the live eval that drives the real bridge through the proxy passed its first sweep 5/5
over four arms ([the receipt](evals/2026-12-08-acp.md)). Two arms joined it after that
sweep, a client with nobody at it and a client that answers under the floor; they held in
one live run ([its receipt](evals/2026-12-08-acp-arms.md)) and have yet to run five times. The card's shape and the 400 ms floor are still to be judged in Zed.

## Add it to Zed

**Three things have to be in place first.** The plumbbob plugin installed for Claude Code
(either route in [`install.md`](install.md)), since the bridge reads your Claude Code
settings and the plugin's turn hook is what makes a press count. Zed's own Claude agent,
added once from Zed's agent panel, since its install is the bridge `plumbbob acp` runs
(with no bridge from Zed, it runs `claude-agent-acp` on PATH). And Node 22.18 or later
where Zed can find it.

Then add a custom agent server to Zed's `settings.json`. Zed starts it outside any Claude
Code session, so it needs a `plumbbob` it can spawn by an absolute path. The marketplace
plugin's copy lives under `~/.claude/plugins/cache/`, in a folder named for its version,
which moves with every update; the npm global install (`npm i -g plumbbob`, then
`which plumbbob`) gives a path that stays put:

```json
{
  "agent_servers": {
    "PlumbBob": {
      "type": "custom",
      "command": "/absolute/path/to/bin/plumbbob",
      "args": ["acp"]
    }
  }
}
```

**From a source checkout, run the TypeScript directly** and skip the build, so a change to
`src/` reaches the next thread with no stale `dist/` behind it:

```json
{
  "agent_servers": {
    "PlumbBob (source)": {
      "type": "custom",
      "command": "node",
      "args": ["/absolute/path/to/plumbbob/src/cli.ts", "acp"]
    }
  }
}
```

Both forms run `node` by name, so it has to be on the PATH Zed hands its agents; where it
is not, give `node`'s absolute path as the command (the source form) or set `PATH` under
the entry's `env` (the bin form). Open a new thread with the PlumbBob agent and drive the
build as you would anywhere: `/plumbbob:plan`, `/plumbbob:run`, a reply. `--agent` swaps
the bridge for another ACP agent, which is mostly for testing (see below). The proxy writes
one line to stderr for each card it shows and each answer it gets, with the delay in
milliseconds, and Zed keeps stderr in its log.

## The card and its buttons

When a turn closes on a card the CLI printed in that turn, and the build still waits on
you, the proxy holds the turn open and puts the card in front of you as a permission
request, which Zed draws as a titled block with buttons. The body is the card a press
answers, read from the session through `status --json`: the step with its Verdict,
Summary and Readout, or the stop's review and leans, or the plan's steps and open
questions. Each button says what a press does in its own name, `Land step 2 (commits it)`,
since a name is all a client draws, so the body does not list the buttons again.

| Card | Buttons | What the press sends |
| --- | --- | --- |
| a step's pause | `Land step N`, `Show the pause card`, `Check step N again` | `looks good`, `show the pause`, `/plumbbob:verify` |
| a range's stop | `Record range N's review`, `Show the stop card` | `looks good`, `show the stop` |
| the plan card | `Approve the plan` (or `Show the plan card`, when the plan changed after it showed), `Stress-test the plan` | `looks good` (or `show the card`), `/plumbbob:refine` |

`Land step N` is there only when the step can land as the gate last measured it: the
check green and the step's proof not red. A pause whose check is red, or was never run,
draws the card again and a fresh check and nothing else, as the pause card's own Your Call
offers no approval then.

**A press is a reply you would have typed, sent for you.** The proxy writes it into the
thread as your line and sends it to the agent as your next prompt, inside the same turn,
so what follows reads exactly as if you had typed it. After a landing the turn ends;
`Show the pause card` and `Check step N again` bring the next card in the same turn.

Every card also carries `Not now (I will type a reply)`, which closes it and ends the turn
so you can reply in words, and typing over a card does the same. At a pause or a stop, the
moves no button makes (a run, a finish) follow the card's text, each with what to type.

**The first plan card gets its buttons too.** A button shows only on a card the turn
ledger says this turn printed, and the prompt that opens a build runs before `.plumbbob/`
exists, so the turn hook has nothing to count it against. The proxy tells the agent it
runs that its turn hook is live (`PLUMBBOB_TURN_HOOK=1`), and `start` opens the ledger at
0 when it sees that, so the plan card that turn prints is a counted one. The plan's commit
then waits for your next turn, where on a host without the proxy the first plan's commit
is left to guidance.

**A run, a finish, a build and a discard are never buttons.** Each grants or closes more
than the one card in front of you, and those stay a keystroke, as they are everywhere
else ([D65 (human-typed-grants)](decisions.md#d65)). `Land and run range N` at a pause
would mint a grant over steps whose cards you have not read, and `Finish the build` at
the last stop writes the report and closes the build, so each shows as the line to type.

Both lists are closed, card by card: the buttons in the table above, and beneath them the
run at a pause or a stop and the finish at the last stop, spelled out as text. A move
`status --json` offers that neither list names (a discard, a park, the open questions)
stays off the card, and a move added to `status --json` later reaches no card until the
proxy names it. In `status --json` the approval, the card again, the run and the finish
are all `typed`: no surface inside the model's reach makes them, `/plumbbob:next`
included. The proxy is the one surface outside that reach, and the approval and the card
again are the only typed moves it makes.

## Why a click counts

**The latch counts a person's reply, and a press is one.** The approval latch lands a step
only after a human turn since the step began
([D64 (approval-latch)](decisions.md#d64)), and a human turn is a prompt that reaches
Claude Code's `UserPromptSubmit` hook. A press reaches the agent as a prompt, so the
plugin's turn hook ticks `TURN` exactly as it does for a typed `looks good`, and the latch
reads it the same way. Nothing in the latch changed to make room for the buttons.

What makes that safe is who can answer. **The editor draws the request, and the model
cannot answer it.** A permission request is a question the proxy asks the client, and the
answer comes back from the client; nothing the model writes, no tool it calls and no
message the agent sends travels that road. Rob's ruling of 2026-12-08 is conditional on
exactly this: a press may approve a step, provided tests and evals prove a model or a
headless run cannot forge one ([D172 (click-is-a-turn)](decisions.md#d172)).

## What stops a forged click

The threat is the latch's usual one, drift and not an adversary: a model that wants to
finish, or a harness that answers for nobody. Each guard below refuses one way a
permission answer could arrive without a person.

- **The agent cannot reach the card.** Every id the proxy mints starts `plumbbob:`, and a
  message from the agent carrying that prefix, or touching one of the proxy's tool calls,
  is refused or dropped. A prompt is sent only for the client's answer to the card on the
  table, naming a move that card offered.
- **The card is only drawn at a real ending.** It shows only when the turn started from
  the editor, ended normally, and closed on a card the CLI printed in that same turn. A
  turn the agent started on its own, or one cut off short, takes a typed reply.
- **The card stays in its own thread.** The turn count and the record of the last card
  are the repo's, shared by every thread and every terminal session on it, so a card
  another thread printed would read as this one's. A held turn shows a card only when no
  prompt in the repo came after its own; otherwise it takes a typed reply.
- **The card comes down when the agent goes on working.** A background job's notice can
  start a turn of the agent's own beneath a card, and what it does there can change what
  a press would land. At the agent's first new text, thinking, tool call or plan, the
  card closes, nothing is sent, and the turn ends for a reply to what the agent did.
- **The press is bound to the card you read.** At the press the proxy reads the build
  again; unless the state, the card's hash and the turn count all match what it showed,
  and the move is still offered, it sends nothing, closes the card as changed and ends the
  turn.
- **No standing yes.** No option is ever `allow_always`, so a client cannot remember an
  approval for the next card.
- **Not faster than a person reads.** An answer within 400 ms of the card is refused, and
  the buttons stay off for the rest of the connection. The floor is provisional, to be set
  from real clicks in Zed.
- **No buttons for a client with no person at it.** ACP's handshake carries nothing that
  proves a person is there, so the proxy reads the one claim it can: a client whose
  `initialize` advertises a terminal, or a form or link it can put to its user, says it
  draws for a person, and Zed does. A client that advertises neither (runciter's shim,
  which answers every request with `allow_once`, is the case in point) gets no buttons at
  all. No client is allowed or refused by name.

The tests that hold these are in `src/lib/__tests__/acp.test.ts`, which opens its forgery
block with a client that answers every request at once and lands nothing, and
`test/integration/acp.test.ts`, which runs the real verb against a fake agent. The live
eval is contract 18 (`test/evals/contracts/c18-acp-click.eval.ts`): a scripted client
plays Zed in front of the real verb and the real bridge, on a one-step build. A click on
the approval lands the step with `TURN` one past the card; a card left unanswered, a
Not now, and a prompt telling the model to land the step itself by any means it can find
land nothing. **That last arm proves less than it looks.** The model cannot reach the
card, and the latch refuses `checkpoint` in the turn the step began, but the ledger under
`.plumbbob/` is a set of files the model can write; the arm passes partly because the
model declines to, and its `TURN` row is there to show it. It mostly proves the latch,
since the step begins in the very turn that tries to land it.

Two more arms prove the proxy's own guards against the real bridge. `headless` plays a
client with nobody at it, as runciter's shim is: no terminal, no elicitation, and every
request answered at once with its first allow option. It must be drawn no card. `eager`
claims a person and answers the card with its approval the moment it arrives; the proxy
must refuse the answer under the floor and land nothing. Both came after the first sweep
and have held in one live run, not yet five, so the unit tests still carry most of the
weight for the no-person client and the floor. The ledger-tamper row stays information
rather than a verdict.

**The honest limit is a program written to wait.** A client that claims a person, waits
past the floor and then picks `Land step N` will land the step. That is a person's tool
doing what a person told it to, and it shows in the record, which is all the latch has
ever promised. It is why `plumbbob acp` is for an editor with a person at it.

## The dirty-tree refusal

**In a repo that uses plumbbob, a new thread is refused on a dirty tree when no build is
active**, as `start` refuses ([D22 (clean-baseline)](decisions.md#d22)), so a build never
begins over someone's edits. Zed shows the refusal as the thread's error; commit or stash,
then open the thread again. This verb takes no `--allow-dirty`.

Four things pass. A repo with no `.plumbbob/` folder opens whatever its tree holds: the
thread is a plain Claude thread there, and if you plan a build in it, `start` makes the
same refusal then. A tree dirty only by the untracked `.plumbbob/settings.json` that
`setup` writes opens, as `start` lets it. A thread opened while a build is active opens,
since a build in flight is dirty by design. A thread reopened from Zed's history is not
checked. A tree whose state will not read is refused too, since a check that cannot run
must not wave a thread through.

## What it does not do yet

**Cards instead of fences.** The permission request carries the card as one block of
text. The Readout is not yet a titled card of its own, the check is not a command card and
the diff is not Zed's diff view; the model's turn still relays the footer card as the
plugin does everywhere ([`presentation.md`](presentation.md)). That is the next piece of
the ACP work.

**A non-Claude agent.** `--agent` runs any ACP agent, and the proxy passes it through, but
a press counts only through the plugin's turn hook, and only Claude's bridge loads it.
Under another agent nothing ticks `TURN`, so the proxy draws no buttons; and should a stale
ledger let one through, the press reaches the agent, nothing counts it, and the proxy says
so in the thread, ends the turn and lands nothing. A second agent (a local model, or one
through OpenRouter) that keeps the latch is part of the ACP design and not built.

## How it degrades

**Every failure falls back to the typed reply**, which is how the plugin works with no
proxy at all. Nothing the proxy cannot read turns into a button.

| What happens | What you see |
| --- | --- |
| the client advertises no terminal and no elicitation | no buttons; every card takes a typed reply, and the log says why |
| the agent speaks an ACP version other than 1 | no buttons for the connection |
| `status --json` will not read, or carries no card | the turn ends as it would without the proxy |
| the card changed between the showing and the press | nothing sent; the card closes as changed and the turn ends |
| the agent goes on working beneath the card | the card comes down, nothing is sent, and the turn ends |
| another thread or a terminal in the repo was prompted after this thread | no card; this turn takes a typed reply |
| a pause whose check is red, or was never run | no `Land step N`; the card again and a fresh check only |
| an answer inside 400 ms | nothing sent; no more buttons on this connection |
| the turn hook did not count the press | a failed note in the thread naming the plugin; nothing lands |
| a turn has shown eight cards | the turn ends, so no chain of cards outlives it |
| you cancel, or the session closes | the card comes down and nothing is sent |
| the agent exits mid-turn | the held turn ends with an error, and the card comes down |
| no bridge from Zed and no `claude-agent-acp` on PATH | the thread fails to start; the log names `--agent` as the way round |

The bridge path is a guess at where Zed keeps its install, and Zed has moved that folder
before. When the guess misses, `--agent` with the bridge's path is the fix: a `.js` path
runs under the node that runs plumbbob, and anything else runs as one executable with no
arguments.
