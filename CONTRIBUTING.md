# Contributing to PlumbBob

Thanks for your interest. PlumbBob is a small, deliberately constrained tool: a lean
TypeScript CLI (one deliberate runtime dependency: [checkride](https://www.npmjs.com/package/checkride))
plus a set of Claude Code skills. This guide covers the setup, the conventions the code
holds itself to, and how to get a change merged.

If you are changing anything non-trivial, it helps to know the design vocabulary first:
[`docs/architecture.md`](docs/architecture.md) for how the layers hang together,
[`docs/techniques.md`](docs/techniques.md) for the methods, and
[`docs/decisions.md`](docs/decisions.md) for the `D#` / `C#` tags the code references.

## Getting set up

PlumbBob uses **pnpm** and runs on **Node ≥ 22.18** (it relies on native TypeScript
type-stripping, so the source runs without a build step).

```sh
pnpm install
pnpm check      # the full gate — run this before every push
pnpm build      # emit dist/ (what the published bin runs); not needed for tests
```

The CLI runs straight from source in development (`node src/cli.ts`), and the tests do the
same, so you rarely need `pnpm build`: only when you want to exercise the published
`dist/cli.js` bin.

## The check gate

`pnpm check` is the one gate, and it must be green before a change lands. It is
[checkride](https://www.npmjs.com/package/checkride) ([**D32 (checkride-gate)**](docs/decisions.md#d32); our sibling package, and
plumbbob's one runtime dependency), which runs the tools this repo configures in waves,
each slot's `order` in `checkride.config.json`: the quick reads first, the type and prose
pass second, the build third, and `test` alone, since vitest saturates every core:

| Wave | Slot | Tool | What it guards |
| --- | --- | --- | --- |
| 1 | `lint` | `oxlint` | correctness lint |
| 1 | `struct` | `ast-grep scan` | the structural constraints (see below) |
| 1 | `dead` | `fallow` | dead code, unused exports/deps, cycles, complexity |
| 1 | `links` | built-in | relative markdown links resolve |
| 1 | `refs` | `scripts/check-refs.ts` | every `D#` / `C#` citation is linked and glossed (see below) |
| 1 | `intent` | `keyframes check --strict` | `keyframes.md`, the root intent plan: its structure, citations, and every pointer it holds resolve |
| 2 | `types` | `tsc --build` | types |
| 2 | `docs` | `markdownlint-cli2` | the docs |
| 2 | `prose` | `vale` | the voice: no em-dashes, no minted dialect, no generated-prose fingerprints, anchored to `docs/voice/` |
| 2 | `spell` | `cspell` | spelling, against the project lexicon in `cspell.json` |
| 3 | `build` | `tsc -p tsconfig.build.json` | the publish artifact still emits |
| alone | `test` | `vitest` | the test suite |

Raw tool output lands in `.check/` (`summary.json` is the index). Narrow the loop while
iterating: `pnpm check --bail`, `pnpm check --only types,lint`. An opt-in `mutation` slot
(Stryker) audits test quality (`pnpm check --include mutation`) and is kept out of the
default gate so the loop stays fast. CI runs the same `pnpm check` and then the build on
every push and pull request (`.github/workflows/ci.yaml`, on the Node floor and the current
major), but it is the slow confirmation: **run `pnpm check` locally** before opening a pull
request.

**A faster second gate exists, and this repo keeps it off.** checkride ships a Stop hook
that runs the narrowed profile under `checkride.config.json`'s `gate` key (everything above
except `test`, back in about two seconds) at the end of every turn that touched a file. It
is a separate gate on a separate plane and never stands in for this one
([**D75 (two-gates)**](docs/decisions.md#d75)). This repo ran it until 0.11.0 and turned it
off: its notice landed right under the turn ending the presentation build exists to keep
clean, and its narrowed run overwrote the summary the pause's `check` row reads. Re-arm it
in `.claude/settings.json` if you want it; the narrow commands above are the tight loop
meanwhile.

## Code conventions

The constraints are real, and the `ast-grep` rules in `rules/` enforce several of them
automatically. Full key in [`docs/decisions.md`](docs/decisions.md); the load-bearing ones:

- **[C1 (functional-only)](docs/decisions.md#c1): functional and procedural only.** No classes, no `this`, no default exports. Use
  plain functions and named exports so every symbol has a stable name. `ast-grep` fails the
  build on a class or a default export.
- **[C2 (few-deliberate-deps)](docs/decisions.md#c2): node builtins plus a few deliberate dependencies.** Import nothing outside
  `node:*` and the explicit allowlist (currently `checkride` alone) in `src/`; `ast-grep`
  flags any other import. A new runtime dependency is a design decision to argue for:
  our own tools first, never a casual install; dev-only tooling is fine.
- **[C4 (never-destroy)](docs/decisions.md#c4) / [C5 (additive-git)](docs/decisions.md#c5): never destroy, additive git only.** Nothing may lose park lines, intent
  edits, or a build's record: `revert` snapshots the tracked build folder across its
  `reset --hard`, `finish` leaves the folder in place as the archive, and every reset
  targets only plumbbob's own recorded SHAs; it never rewrites pushed history. `ast-grep`
  backs both: deletions compile only in their sanctioned files, no history-rewriting git
  token (`push`, `rebase`, `--amend`, …) appears as a string literal, and `resetHard`
  imports only in `revert.ts`.

`rules/` also enforces four architectural invariants: `no-process-exit` (only the bin
entry exits, so verbs stay testable), `no-console` (write through `process.stdout` /
`process.stderr`), `centralize-subprocess` (spawn only in `lib/git.ts`, `lib/check.ts`,
`lib/agents.ts`, `lib/acp-agent.ts`, `verbs/spike.ts`), and `function-doc-comment` (every top-level function
in `src/` carries a `/** */` doc comment, at error severity, so a new function without
one fails the gate); plus decision-level tripwires: the agent path can't
import loop-advancing verbs ([C6 (no-advance-verb)](docs/decisions.md#c6)) or sync spawns ([D60 (async-spawn)](docs/decisions.md#d60)), excludes never touch
`.gitignore` ([D33 (info-exclude)](docs/decisions.md#d33)), and no `CLAUDECODE` session-sniffing guard can return ([D13 (no-edit-guards)](docs/decisions.md#d13)).
If the gate rejects an edit for one of these, that is by design.

When you make a genuinely new design decision, give it the next free `D#` and a short
slug, and add an entry to [`docs/decisions.md`](docs/decisions.md) carrying the
`<a id="d#"></a>` anchor every citation will point at. Cite it as one link that carries
that slug verbatim ([**D75 (two-gates)**](docs/decisions.md#d75), not a bare `D75`) with
an absolute GitHub URL from `skills/` and `templates/`, which ship without `docs/`, and
with the gloss alone in anything the CLI prints, where a markdown link is noise. The
`refs` slot checks all of that; the full rule, and the three places it deliberately does
not reach, are [**D74 (glossed-citations)**](docs/decisions.md#d74).

## Tests

The layout encodes intent; match it when you add tests:

- **Unit tests** sit in a `__tests__/` folder **next to the module they cover** (for example
  `src/lib/__tests__/git.test.ts`). Verbs are plain `(cwd, args)` functions that return
  an exit code and never call `process.exit`, so they unit-test in-process; five of them
  (`agent`, `check`, `checkpoint`, `doctor`, `start`) spawn, so they are async and return
  a `Promise<number>`.
- **Multi-module tests** live under `test/` in labeled folders: `test/integration/` (tests
  that spawn the real CLI), `test/e2e/` (full-session lifecycles), `test/contract/`
  (static checks like the SKILL.md frontmatter contract), and `test/evals/` (the eval
  tier: contracts driven against a live Claude Code by `pnpm eval:baseline`,
  `pnpm eval:latched`, and `pnpm eval:report`, never by the gate; the receipts land in
  `docs/evals/`).
- **Shared helpers** go in `test/helpers/` (`fixture-repo.ts` for subprocess tests,
  `temp-repo.ts` and `capture-io.ts` for in-process ones, `run-hook.ts` to feed a hook a
  synthetic harness event, and `socket-stdin.ts` to hand the CLI a socket as stdin).

`vitest` discovers both `src/**/*.test.ts` and `test/**/*.test.ts`. The build excludes
`src/**/__tests__/**`, so colocated tests never ship in `dist/`. Add or update tests with
any behavior change: `fallow` will also flag an export that nothing (including a test)
references.

## Documentation

Docs are hand-written markdown under `docs/` (plus this file and the `README`).
`markdownlint-cli2` enforces structure; line length is intentionally unrestricted, so wrap prose
naturally. If you change a verb's behavior or output, update
[`docs/cli-reference.md`](docs/cli-reference.md), and check whether
[`docs/happy-path.md`](docs/happy-path.md) or [`docs/runs.md`](docs/runs.md) shows the
affected output. The shape of a turn
(what prints, in what order, owned by whom) is specified in
[`docs/presentation.md`](docs/presentation.md); a change to the shape is a change to that
file first, and the verbs, the skills, and the happy path follow it. Before writing prose,
read the exemplars in [`docs/voice/`](docs/voice/) and match that register; the `prose`
slot enforces the mechanical half. Screenshots and recordings live under
[`docs/media/`](docs/media/), whose README is the shot list.

## Commits and releases

- **Conventional commits.** Use `type(scope): summary` (`feat`, `fix`, `refactor`, `docs`,
  `chore`, `test`, `build`, and so on). Keep the summary in the imperative mood. The repo's
  history is the style reference.
- **TIL lines (optional).** This repo records genuine lessons as a `TIL:` line in the
  commit body; use one when a change taught you something non-obvious, skip it otherwise.
- **Releases.** Versioning follows semver with a Keep a Changelog `CHANGELOG.md`; the
  in-repo `/version` skill bumps `package.json`, adds the changelog entry, then tags and
  pushes, which triggers the npm publish and the GitHub Release. Don't bump the version
  in a feature PR: that's a separate release step.

## Submitting a change

1. Branch off `main`.
2. Make the change, with tests, keeping the constraints above.
3. Run `pnpm check` until it is green.
4. Open a pull request with a conventional-commit-style title and a short description of the
   *why*.

Small, focused changes are easier to review and merge, the same calibration discipline the
tool itself preaches: size the change to the work.
