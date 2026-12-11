import { describe, expect, it } from 'vitest'
import {
  ANSWER_FLOOR_MS,
  MAX_CARDS,
  NOT_NOW,
  PROXY_ID_PREFIX,
  cardKind,
  cardMoves,
  createAcpProxy,
  drawsForAPerson,
  mergeResults,
  parseStatus,
  spelledMoves,
  type AcpProxy,
  type BuildStatus,
  type CardKind,
  type RpcMessage,
  type TurnMark,
} from '../acp.ts'
import { buildState, movesFor, tasksFor, type MovesInput } from '../moves.ts'
import type { OrientInput } from '../orient.ts'

// Fixtures come from the real `movesFor`, so the buttons are tested against
// what `status --json` actually offers, not a hand-typed list.
const STEPS = (done: ReadonlyArray<number>): string =>
  [
    '# Proxy',
    '',
    '## Steps',
    '',
    `1. [${done.includes(1) ? 'x' : ' '}] First — **done when:** ok`,
    '   - seam: `src/a.ts`',
    `2. [${done.includes(2) ? 'x' : ' '}] Second — **done when:** ok`,
    '   - seam: `src/b.ts`',
    `3. [${done.includes(3) ? 'x' : ' '}] Third — **done when:** ok`,
    '   - seam: `src/c.ts`',
    '',
    '## Build ranges',
    '',
    "1. `/plumbbob:build 1`, **stop:** at step 1's pause, approve the schema",
    '2. `/plumbbob:build 2-3`, **stop:** review the parser',
    '',
  ].join('\n')

function at(intent: string, over: Partial<OrientInput> = {}): OrientInput {
  return { intent, buildLog: '', checkpoints: 'baseline abc\nplan def\n', inFlight: null, spiking: false, requested: null, outOfBand: 0, waiting: null, ...over }
}

function statusOf(orient: OrientInput, over: Partial<Omit<MovesInput, 'orient'>> = {}): BuildStatus {
  const input: MovesInput = { orient, paused: null, waiting: null, planCard: null, landable: true, ...over }
  const state = buildState(input)
  const moves = movesFor(input)
  // The card `status --json` carries where one waits, as `cardOnTable` decides it.
  const first = moves[0]?.id
  const kind: CardKind | null = state === 'paused' ? 'pause' : state === 'stop-waiting' ? 'stop' : first === 'approve-plan' || first === 'show-plan' ? 'plan' : null
  const step = kind === 'pause' ? orient.inFlight : null
  const range = kind === 'stop' ? (input.waiting?.range ?? null) : null
  const card = kind === null ? null : { kind, step, range, hash: `${kind}-${step ?? range ?? 'plan'}`, text: `CARD ${kind} ${step ?? range ?? ''}: what the person approves` }
  return { state, moves, tasks: tasksFor(orient, null), card }
}

/** The same status, with its card's hash changed: the card on the table is another one. */
function rehashed(status: BuildStatus): BuildStatus {
  return { ...status, card: status.card === null ? null : { ...status.card, hash: `${status.card.hash}-edited` } }
}

// What Zed says in its `initialize`: it runs terminals, so it draws for a person.
const EDITOR_INIT = { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: true }, clientInfo: { name: 'zed', version: '1.0.0' } }

// What runciter's shim says: neither fs nor terminal, and no name.
const HEADLESS_INIT = { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } }

const PAUSED = statusOf(at(STEPS([1]), { inFlight: 2 }), { paused: 2 })
const PAUSED_RED = statusOf(at(STEPS([1]), { inFlight: 2 }), { paused: 2, landable: false })
const PAUSED_3 = statusOf(at(STEPS([1, 2]), { inFlight: 3 }), { paused: 3 })
const IN_FLIGHT = statusOf(at(STEPS([1]), { inFlight: 2 }))
const STOP = statusOf(at(STEPS([1])), { waiting: { range: 1, count: 2 } })
const LAST_STOP = statusOf(at(STEPS([1, 2, 3])), { waiting: { range: 2, count: 2 } })
const PLAN = statusOf(at(STEPS([]), { checkpoints: 'baseline abc\n' }), { planCard: 'shown' })
const PLAN_CHANGED = statusOf(at(STEPS([]), { checkpoints: 'baseline abc\n' }), { planCard: 'changed' })
const PLAN_UNSHOWN = statusOf(at(STEPS([]), { checkpoints: 'baseline abc\n' }))
const BOUNDARY = statusOf(at(STEPS([1])))
const DONE = statusOf(at(STEPS([1, 2, 3])))

type Option = { optionId: string; name: string; kind: string; _meta?: { plumbbob: { does: string } } }
type Ask = { sessionId: string; toolCall: { toolCallId: string; title: string; kind: string; content: unknown[] }; options: Option[]; _meta: unknown }

/**
 * A proxy over recorded I/O, with a clock, a turn ledger and the state set by
 * the test. It opens with the client's `initialize` (an editor's, unless `init`
 * names another, or is false for none) and clears what that sent.
 */
function harness(
  start: BuildStatus | null,
  opts: { refusal?: string | null; onClient?: (m: RpcMessage, proxy: AcpProxy) => void; init?: Record<string, unknown> | false } = {},
) {
  const client: RpcMessage[] = []
  const child: RpcMessage[] = []
  const logs: string[] = []
  const asked: string[] = []
  const refusedFor: string[] = []
  const state = { status: start as BuildStatus | null, mark: { turn: 5, decisionAt: 5 } as TurnMark, clock: 0, statusThrows: false }
  const h = {
    client,
    child,
    logs,
    asked,
    refusedFor,
    state,
    proxy: undefined as unknown as AcpProxy,
    /** Open a session in `cwd`, named `id` by the agent. */
    session(id = 's1', cwd = '/repo', request: string | number = `new-${id}`): void {
      h.proxy.fromClient({ jsonrpc: '2.0', id: request, method: 'session/new', params: { cwd, mcpServers: [] } })
      h.proxy.fromChild({ jsonrpc: '2.0', id: request, result: { sessionId: id } })
    },
    prompt(id: string | number = 7, sessionId = 's1'): void {
      h.proxy.fromClient({ jsonrpc: '2.0', id, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: 'go' }] } })
    },
    open(): void {
      h.session()
      h.prompt()
    },
    endTurn(id: RpcMessage['id'] = 7, result: unknown = { stopReason: 'end_turn' }): void {
      h.proxy.fromChild({ jsonrpc: '2.0', id, result })
    },
    asks(): RpcMessage[] {
      return client.filter((m) => m.method === 'session/request_permission')
    },
    ask(): RpcMessage | undefined {
      return h.asks().at(-1)
    },
    params(): Ask {
      return h.ask()?.params as Ask
    },
    prompts(): RpcMessage[] {
      return child.filter((m) => m.method === 'session/prompt')
    },
    /** Answer the latest card after a person's pause. */
    pick(optionId: string, after = 1500): void {
      state.clock += after
      h.proxy.fromClient({ jsonrpc: '2.0', id: h.ask()?.id ?? null, result: { outcome: { outcome: 'selected', optionId } } })
    },
    /** The turn hook counted a prompt; `card` says whether the turn then printed a card. */
    tick(card = false): void {
      const turn = (state.mark.turn ?? 0) + 1
      state.mark = { turn, decisionAt: card ? turn : state.mark.decisionAt }
    },
    responses(id: string | number): RpcMessage[] {
      return client.filter((m) => m.id === id && m.method === undefined)
    },
  }
  h.proxy = createAcpProxy({
    toClient: (m) => {
      client.push(m)
      opts.onClient?.(m, h.proxy)
    },
    toChild: (m) => child.push(m),
    readStatus: (cwd) => {
      asked.push(cwd)
      if (state.statusThrows) throw new Error('status broke')
      return state.status
    },
    readMark: () => state.mark,
    refusal: (cwd) => {
      refusedFor.push(cwd)
      return opts.refusal ?? null
    },
    now: () => state.clock,
    log: (line) => logs.push(line),
  })
  const init = opts.init ?? EDITOR_INIT
  if (init !== false) {
    h.proxy.fromClient({ jsonrpc: '2.0', id: 0, method: 'initialize', params: init })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 0, result: { protocolVersion: 1 } })
    client.length = 0
    child.length = 0
    logs.length = 0
  }
  return h
}

describe('cardMoves: a closed set of buttons per card, from what status really offers', () => {
  it('offers the approval, the card again and a fresh check at a pause, never the run beside them', () => {
    expect(PAUSED.moves.map((m) => m.id)).toContain('run')
    expect(cardMoves(PAUSED).map((m) => m.id)).toEqual(['approve', 'show-pause', 'verify'])
  })

  it('offers no approval at a pause the gate has not passed', () => {
    expect(cardMoves(PAUSED_RED).map((m) => m.id)).toEqual(['show-pause', 'verify'])
  })

  it('offers the review and the card again at a stop, never the next run or the finish', () => {
    expect(STOP.moves[0]?.id).toBe('run')
    expect(cardMoves(STOP).map((m) => m.id)).toEqual(['approve', 'show-stop'])
    expect(LAST_STOP.moves[0]?.id).toBe('finish')
    expect(cardMoves(LAST_STOP).map((m) => m.id)).toEqual(['approve', 'show-stop'])
  })

  it('offers only answers to the plan card while the plan is undecided: no run, build or sharpen', () => {
    expect(PLAN.moves.map((m) => m.id)).toEqual(expect.arrayContaining(['approve-plan', 'run', 'build', 'step', 'refine']))
    expect(cardMoves(PLAN).map((m) => m.id)).toEqual(['approve-plan', 'refine'])
    expect(cardMoves(PLAN_CHANGED).map((m) => m.id)).toEqual(['show-plan', 'refine'])
  })

  it('offers nothing where no card waits on the person', () => {
    for (const status of [BOUNDARY, IN_FLIGHT, DONE, PLAN_UNSHOWN, null]) {
      expect(cardKind(status)).toBeNull()
      expect(cardMoves(status)).toEqual([])
    }
    expect(cardMoves({ state: 'no-session', moves: [], tasks: [], card: null })).toEqual([])
  })

  it('offers nothing where status carries no card to bind a button to, or one of another kind', () => {
    expect(cardMoves({ ...PAUSED, card: null })).toEqual([])
    expect(cardMoves({ ...PAUSED, card: STOP.card })).toEqual([])
    expect(cardKind({ ...PLAN, card: null })).toBeNull()
  })

  it('never makes a button of a move that grants, closes or discards, in any state', () => {
    for (const status of [PAUSED, PAUSED_3, PAUSED_RED, STOP, LAST_STOP, PLAN, PLAN_CHANGED]) {
      const ids = cardMoves(status).map((m) => m.id)
      for (const never of ['run', 'finish', 'build', 'step', 'abandon', 'revert', 'park', 'questions']) {
        expect(ids).not.toContain(never)
      }
    }
  })

  it('offers a move only with the one reply its button may send', () => {
    const forged: BuildStatus = {
      ...PAUSED,
      moves: PAUSED.moves.map((m) => (m.id === 'approve' ? { ...m, command: 'plumbbob use x; rm -rf .' } : m)),
    }
    expect(cardMoves(forged).map((m) => m.id)).toEqual(['show-pause', 'verify'])
  })
})

describe('the allowlist per card: what a button makes, what the card spells out, and nothing else', () => {
  // Each row names every move the card takes, so a move `status --json` gains
  // later reaches no card until the proxy names it, and this table with it.
  const ROWS: ReadonlyArray<readonly [string, BuildStatus, ReadonlyArray<string>, ReadonlyArray<string>]> = [
    ['a pause with the rest of its range to run', PAUSED, ['approve', 'show-pause', 'verify'], ['run']],
    ["a pause at its range's last step", PAUSED_3, ['approve', 'show-pause', 'verify'], []],
    ['a pause the gate has not passed', PAUSED_RED, ['show-pause', 'verify'], []],
    ['a stop with a range after it', STOP, ['approve', 'show-stop'], ['run']],
    ["the plan's last stop", LAST_STOP, ['approve', 'show-stop'], ['finish']],
    ['the plan card over the plan as it reads', PLAN, ['approve-plan', 'refine'], []],
    ['the plan card over a plan changed since', PLAN_CHANGED, ['show-plan', 'refine'], []],
  ]

  it.each(ROWS)('%s', (_name, status, buttons, spelled) => {
    expect(cardMoves(status).map((m) => m.id)).toEqual(buttons)
    expect(spelledMoves(status).map((m) => m.id)).toEqual(spelled)
  })

  it('keeps "Land and run range" and "Finish the build" off every button, and spells each out where the state offers it', () => {
    expect(PAUSED.moves.find((m) => m.id === 'run')?.label).toBe('Land and run range 2')
    expect(LAST_STOP.moves.find((m) => m.id === 'finish')?.label).toBe('Finish the build')
    for (const [, status] of ROWS) {
      expect(cardMoves(status).map((m) => m.id)).not.toContain('run')
      expect(cardMoves(status).map((m) => m.id)).not.toContain('finish')
      for (const id of ['run', 'finish']) {
        const offered = status.moves.find((m) => m.id === id)
        expect(spelledMoves(status).some((m) => m.id === id)).toBe(status.card?.kind !== 'plan' && offered !== undefined)
      }
    }
  })

  it('makes no typed move but the card\'s approval and the card again: every other typed move is text to type, or left off', () => {
    for (const [, status] of ROWS) {
      for (const move of cardMoves(status).filter((m) => m.typed)) {
        expect(['approve', 'approve-plan', 'show-pause', 'show-stop', 'show-plan']).toContain(move.id)
      }
      for (const move of spelledMoves(status)) {
        expect(move.typed).toBe(true)
      }
    }
  })

  it('spells out nothing where no card waits, and nothing whose command is not the one it may show', () => {
    for (const status of [BOUNDARY, IN_FLIGHT, DONE, PLAN_UNSHOWN, null]) {
      expect(spelledMoves(status)).toEqual([])
    }
    const forged: BuildStatus = { ...PAUSED, moves: PAUSED.moves.map((m) => (m.id === 'run' ? { ...m, command: '/plumbbob:build --auto' } : m)) }
    expect(spelledMoves(forged)).toEqual([])
  })

  it('never lists the same move as a button and as text', () => {
    for (const [, status] of ROWS) {
      const buttons = new Set(cardMoves(status).map((m) => m.id))
      expect(spelledMoves(status).filter((m) => buttons.has(m.id))).toEqual([])
    }
  })
})

describe('parseStatus', () => {
  it('reads the shape the proxy needs, and nothing else', () => {
    expect(parseStatus(JSON.parse(JSON.stringify(PAUSED)))).not.toBeNull()
    expect(parseStatus({ state: 'paused' })).toBeNull()
    expect(parseStatus({ state: 'paused', moves: [{ id: 'approve' }] })).toBeNull()
    expect(parseStatus(null)).toBeNull()
    expect(parseStatus([])).toBeNull()
  })
})

describe('mergeResults: one turn, so one result', () => {
  it('keeps the latest stop reason and sums the usage both sides report', () => {
    const merged = mergeResults(
      { stopReason: 'end_turn', usage: { inputTokens: 100, outputTokens: 2000, totalTokens: 2100 } },
      { stopReason: 'end_turn', usage: { inputTokens: 10, outputTokens: 30, totalTokens: 40 }, _meta: { x: 1 } },
    )
    expect(merged).toEqual({ stopReason: 'end_turn', usage: { inputTokens: 110, outputTokens: 2030, totalTokens: 2140 }, _meta: { x: 1 } })
  })

  it('leaves usage out when only one side reports it, rather than under-report', () => {
    expect(mergeResults({ stopReason: 'end_turn' }, { stopReason: 'end_turn', usage: { totalTokens: 5 } })).toEqual({ stopReason: 'end_turn' })
    expect(mergeResults({ usage: { totalTokens: 5 } }, undefined)).toEqual({ stopReason: 'end_turn' })
  })
})

describe('createAcpProxy: the card', () => {
  it('passes a turn straight through when the build waits on nothing', () => {
    const h = harness(BOUNDARY)
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    expect(h.client.at(-1)).toEqual({ jsonrpc: '2.0', id: 7, result: { stopReason: 'end_turn' } })
  })

  it('draws the card as one tool call and one request that carry the same fields', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const [update, ask] = h.client.slice(-2) as [RpcMessage, RpcMessage]
    const call = (update.params as { update: Record<string, unknown> }).update
    expect(call).toMatchObject({ sessionUpdate: 'tool_call', kind: 'other', status: 'pending', title: 'plumbbob: Step 2 (1 of 2): Second, at its pause' })
    expect(ask.method).toBe('session/request_permission')
    expect(ask.id).toMatch(new RegExp(`^${PROXY_ID_PREFIX}`))
    const params = ask.params as Ask
    expect(params.toolCall).toMatchObject({ toolCallId: call['toolCallId'], title: call['title'], kind: 'other' })
    expect(params.options.map(({ optionId, name, kind }) => ({ optionId, name, kind }))).toEqual([
      { optionId: 'move:approve', name: 'Land step 2 (commits it)', kind: 'allow_once' },
      { optionId: 'move:show-pause', name: 'Show the pause card (nothing lands)', kind: 'allow_once' },
      { optionId: 'move:verify', name: 'Check step 2 again (nothing lands)', kind: 'allow_once' },
      { optionId: NOT_NOW, name: 'Not now (I will type a reply)', kind: 'reject_once' },
    ])
    expect(params._meta).toEqual({ plumbbob: { approval: true, card: 'pause-2' } })
    // The client's turn is still open: no response with its id has gone out.
    expect(h.responses(7)).toEqual([])
  })

  it('lists what to type beside the buttons, and never tells the person to type what a button does', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const body = JSON.stringify(h.params().toolCall.content)
    expect(body).toContain('/plumbbob:run')
    for (const move of cardMoves(PAUSED)) {
      expect(body).not.toContain(move.description)
    }
  })

  it('names the stop and the plan in the title', () => {
    for (const [status, title] of [
      [STOP, 'plumbbob: the range is at its stop'],
      [PLAN, 'plumbbob: the plan waits for your approval'],
      [PLAN_CHANGED, 'plumbbob: the plan changed after its card showed'],
    ] as const) {
      const h = harness(status)
      h.open()
      h.endTurn()
      expect(h.params().toolCall.title).toBe(title)
    }
  })

  it('never offers a standing answer, in any card', () => {
    for (const status of [PAUSED, PAUSED_RED, STOP, LAST_STOP, PLAN, PLAN_CHANGED]) {
      const h = harness(status)
      h.open()
      h.endTurn()
      for (const option of h.params().options) {
        expect(['allow_once', 'reject_once']).toContain(option.kind)
      }
    }
  })

  it('shows no card for a turn that did not close on a card the CLI printed in it', () => {
    // The pause stamp stands until the step lands, but a question asked at the
    // pause, a park or a second thread's turn prints no card: TURN moved past it.
    const h = harness(PAUSED)
    h.state.mark = { turn: 6, decisionAt: 5 }
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    expect(h.responses(7)).toHaveLength(1)
  })

  it('shows no card where no turn hook keeps the count', () => {
    const h = harness(PAUSED)
    h.state.mark = { turn: null, decisionAt: null }
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
  })

  it('shows no card for a turn that did not end normally', () => {
    for (const stopReason of ['cancelled', 'max_tokens', 'refusal']) {
      const h = harness(PAUSED)
      h.open()
      h.endTurn(7, { stopReason })
      expect(h.ask()).toBeUndefined()
      expect(h.client.at(-1)).toEqual({ jsonrpc: '2.0', id: 7, result: { stopReason } })
    }
  })

  it('ends the turn when the state will not read, and the next turn is normal', () => {
    const h = harness(PAUSED)
    h.state.statusThrows = true
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    expect(h.responses(7)).toHaveLength(1)
    expect(h.logs.join('\n')).toContain('status broke')
    h.state.statusThrows = false
    h.prompt(8)
    h.endTurn(8)
    expect(h.ask()).toBeDefined()
  })

  it('reads the state of the directory each session opened in', () => {
    const h = harness(PAUSED)
    h.session('sa', '/a')
    h.session('sb', '/b')
    h.prompt(7, 'sa')
    h.endTurn(7)
    h.prompt(8, 'sb')
    h.endTurn(8)
    expect(h.asked).toEqual(['/a', '/b'])
  })

  it('keeps the card in the thread that printed it: a second thread on the repo gets none, and voids the first', () => {
    const h = harness(PAUSED)
    h.session('s1')
    h.session('s2')
    h.prompt(7, 's1')
    h.endTurn(7)
    expect(h.asks()).toHaveLength(1)
    // A question in the second thread: the hook counts it, and it prints no card.
    h.prompt(8, 's2')
    h.tick()
    h.endTurn(8)
    expect(h.asks()).toHaveLength(1)
    expect(h.responses(8)).toHaveLength(1)
    // The first thread's card no longer answers the build as it stands.
    h.state.clock += 2000
    h.proxy.fromClient({ jsonrpc: '2.0', id: h.asks()[0]?.id ?? null, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
    expect(h.prompts().map((m) => m.id)).toEqual([7, 8])
    expect(h.responses(7)).toHaveLength(1)
  })

  it('shows no card in a thread prompted before the one that printed it', () => {
    const h = harness(PAUSED)
    h.state.mark = { turn: 3, decisionAt: null }
    h.session('s1')
    h.session('s2')
    // The first thread is asked something, and the hook counts it.
    h.prompt(7, 's1')
    h.tick()
    // The second thread is prompted after it, and its turn prints the pause card.
    h.prompt(8, 's2')
    h.tick(true)
    // The first thread's turn ends after the card: the card is not its own.
    h.endTurn(7)
    expect(h.asks()).toEqual([])
    expect(h.responses(7)).toHaveLength(1)
    // The thread that printed it shows it.
    h.endTurn(8)
    expect(h.params().sessionId).toBe('s2')
    h.pick('move:approve')
    expect(h.prompts().map((m) => (m.params as { sessionId: string }).sessionId)).toEqual(['s1', 's2', 's2'])
  })

  it('shows no card when a prompt elsewhere in the repo, such as a terminal, printed it during this turn', () => {
    const h = harness(PAUSED)
    h.state.mark = { turn: 3, decisionAt: null }
    h.open()
    h.tick()
    // A terminal session in the same repo is prompted and prints the card.
    h.tick(true)
    h.endTurn()
    expect(h.asks()).toEqual([])
    expect(h.responses(7)).toHaveLength(1)
  })

  it('shows the card for a turn the hook counted once, and for one where no hook had counted before', () => {
    const counted = harness(PAUSED)
    counted.state.mark = { turn: 3, decisionAt: null }
    counted.open()
    counted.tick(true)
    counted.endTurn()
    expect(counted.asks()).toHaveLength(1)
    const fresh = harness(PAUSED)
    fresh.state.mark = { turn: null, decisionAt: null }
    fresh.open()
    fresh.tick(true)
    fresh.endTurn()
    expect(fresh.asks()).toHaveLength(1)
  })

  it('passes a turn through in a session it never saw open', () => {
    const h = harness(PAUSED)
    h.prompt(7, 'stranger')
    h.endTurn(7)
    expect(h.ask()).toBeUndefined()
    expect(h.responses(7)).toHaveLength(1)
  })
})

describe('createAcpProxy: a pick', () => {
  it('sends a picked move to the agent as the reply, inside the same turn, and ends the turn after a landing', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:approve')
    const tail = h.client.slice(-2).map((m) => (m.params as { update: { sessionUpdate: string; status?: string } }).update)
    expect(tail[0]).toMatchObject({ sessionUpdate: 'tool_call_update', status: 'completed' })
    expect(tail[1]).toMatchObject({ sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'looks good' } })
    const sent = h.prompts().at(-1)
    expect(sent?.params).toEqual({ sessionId: 's1', prompt: [{ type: 'text', text: 'looks good' }] })
    // The hook counts it and the next step's pause prints its card in the same
    // turn, but a landing ends the turn: the next card waits for the next prompt.
    h.tick(true)
    h.endTurn(sent?.id ?? null)
    expect(h.asks()).toHaveLength(1)
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason: 'end_turn' } }])
  })

  it('shows the next card when a picked move brings a card back, until Not now', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:show-pause')
    h.tick(true)
    h.endTurn(h.prompts().at(-1)?.id ?? null)
    expect(h.asks()).toHaveLength(2)
    expect(h.asks()[1]?.id).not.toBe(h.asks()[0]?.id)
    expect(h.responses(7)).toEqual([])
    h.pick(NOT_NOW)
    expect(h.responses(7)).toHaveLength(1)
  })

  it('stops showing cards in one held turn after the cap', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    for (let i = 0; i < MAX_CARDS + 2; i++) {
      if (h.responses(7).length > 0) break
      h.pick('move:show-pause')
      h.tick(true)
      h.endTurn(h.prompts().at(-1)?.id ?? null)
    }
    expect(h.asks()).toHaveLength(MAX_CARDS)
    expect(h.responses(7)).toHaveLength(1)
  })

  it("ends the turn with both legs' usage summed", () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn(7, { stopReason: 'end_turn', usage: { totalTokens: 100000 } })
    h.pick('move:approve')
    h.tick()
    h.endTurn(h.prompts().at(-1)?.id ?? null, { stopReason: 'end_turn', usage: { totalTokens: 380 } })
    expect(h.client.at(-1)).toEqual({ jsonrpc: '2.0', id: 7, result: { stopReason: 'end_turn', usage: { totalTokens: 100380 } } })
  })

  it('ends the turn with the error when the agent refuses the picked move, and shows no card', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:approve')
    const error = { code: -32603, message: 'session ended' }
    h.proxy.fromChild({ jsonrpc: '2.0', id: h.prompts().at(-1)?.id ?? null, error })
    expect(h.asks()).toHaveLength(1)
    expect(h.client.at(-1)).toEqual({ jsonrpc: '2.0', id: 7, error })
  })

  it('says so and ends the turn when the turn hook did not count the pick', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:show-pause')
    h.endTurn(h.prompts().at(-1)?.id ?? null)
    expect(h.asks()).toHaveLength(1)
    expect(h.responses(7)).toHaveLength(1)
    const note = h.client.find((m) => JSON.stringify(m).includes('turn hook did not count'))
    expect(note).toBeDefined()
  })

  it('passes an agent error on the client prompt through, with no card', () => {
    const h = harness(PAUSED)
    h.open()
    const answer = { jsonrpc: '2.0' as const, id: 7, error: { code: -32000, message: 'Authentication required' } }
    h.proxy.fromChild(answer)
    expect(h.ask()).toBeUndefined()
    expect(h.client.at(-1)).toEqual(answer)
  })

  it('lets the turn end on Not now, and as cancelled on a cancelled card', () => {
    for (const [outcome, stopReason] of [
      [{ outcome: 'selected', optionId: NOT_NOW }, 'end_turn'],
      [{ outcome: 'cancelled' }, 'cancelled'],
    ] as const) {
      const h = harness(PAUSED)
      h.open()
      h.endTurn()
      h.state.clock += 2000
      h.proxy.fromClient({ jsonrpc: '2.0', id: h.ask()?.id ?? null, result: { outcome } })
      expect(h.prompts()).toHaveLength(1)
      expect(h.client.at(-2)?.params).toMatchObject({ update: { sessionUpdate: 'tool_call_update', status: 'completed' } })
      expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason } }])
    }
  })
})

describe('createAcpProxy: the card says what a click approves', () => {
  it('opens on the card status carries, then what to type for the rest, and leaves the buttons to say what they do', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const content = h.params().toolCall.content as Array<{ content: { text: string } }>
    const body = content[0]?.content.text ?? ''
    expect(body.startsWith(PAUSED.card?.text ?? '?')).toBe(true)
    expect(body).toContain('- `/plumbbob:run`: Land and run range 2')
    // The buttons are not listed again in the body, and nothing tells the person to type what a button does.
    expect(body).not.toContain('Show the pause card')
    expect(body).not.toContain('Not now')
    expect(body).not.toMatch(/Type `(looks good|show the pause)`/)
  })

  it("says what a press does in each button's own name, the one field a client draws", () => {
    for (const status of [PAUSED, STOP, PLAN, PLAN_CHANGED]) {
      const h = harness(status)
      h.open()
      h.endTurn()
      for (const option of h.params().options) {
        expect(option.name).toMatch(/\(.+\)$/)
        expect(option.name).not.toMatch(/Type /)
      }
    }
    const h = harness(STOP)
    h.open()
    h.endTurn()
    expect(h.params().options[0]?.name).toBe("Record range 1's review (every lean as proposed)")
  })

  it('shows no card when status reads with no card to show, and the turn ends as it came', () => {
    const h = harness({ ...PAUSED, card: null })
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    expect(h.responses(7)).toHaveLength(1)
  })
})

describe('createAcpProxy: a click is bound to the card it answers', () => {
  it('sends nothing, closes the card as stale and ends the turn when the card on the table changed since it showed', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const shown = h.params().toolCall.toolCallId
    // The same state, the same moves, the same TURN: only the card's substance moved (a rewritten review, a changed diff).
    h.state.status = rehashed(PAUSED)
    h.pick('move:approve')
    expect(h.prompts()).toHaveLength(1)
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason: 'end_turn' } }])
    const closed = h.client.find((m) => {
      const update = (m.params as { update?: { toolCallId?: string; sessionUpdate?: string } } | undefined)?.update
      return update?.toolCallId === shown && update.sessionUpdate === 'tool_call_update'
    })
    expect(closed?.params).toMatchObject({ update: { sessionUpdate: 'tool_call_update', status: 'completed', title: expect.stringContaining('changed after it showed') } })
    // No second card follows a stale one.
    expect(h.asks()).toHaveLength(1)
  })

  it('sends the move when the card on the table is the one that showed', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    // A fresh read of the same card: a new object, the same hash.
    h.state.status = JSON.parse(JSON.stringify(PAUSED)) as BuildStatus
    h.pick('move:approve')
    expect(h.prompts()).toHaveLength(2)
    expect(h.prompts()[1]?.params).toMatchObject({ prompt: [{ type: 'text', text: 'looks good' }] })
  })

  it('sends nothing when the build moved on between the card and the click', () => {
    for (const moved of [BOUNDARY, PAUSED_3, PAUSED_RED, STOP]) {
      const h = harness(PAUSED)
      h.open()
      h.endTurn()
      h.state.status = moved
      h.pick('move:approve')
      expect(h.prompts()).toHaveLength(1)
    }
  })

  it('sends nothing when anyone typed in this repo since the card showed', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.tick()
    h.pick('move:approve')
    expect(h.prompts()).toHaveLength(1)
    expect(h.responses(7)).toHaveLength(1)
  })

  it('takes a typed message over the card as the reply: the turn ends first, and the old card sends nothing', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const old = h.ask()
    h.prompt(8)
    expect(h.responses(7)).toHaveLength(1)
    expect(h.child.at(-1)?.id).toBe(8)
    h.state.clock += 2000
    h.proxy.fromClient({ jsonrpc: '2.0', id: old?.id ?? null, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
    expect(h.prompts().map((m) => m.id)).toEqual([7, 8])
  })

  it('holds one turn per session: a second prompt answered while one is held passes through', () => {
    const h = harness(PAUSED)
    h.session()
    h.prompt(7)
    h.prompt(8)
    h.endTurn(7)
    h.endTurn(8)
    expect(h.asks()).toHaveLength(1)
    expect(h.responses(8)).toHaveLength(1)
    expect(h.responses(7)).toEqual([])
    h.pick(NOT_NOW)
    expect(h.responses(7)).toHaveLength(1)
  })

  it('answers each card once: a second answer to the same request sends nothing', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const id = h.ask()?.id ?? null
    const answer = { jsonrpc: '2.0' as const, id, result: { outcome: { outcome: 'selected', optionId: 'move:show-pause' } } }
    h.state.clock += 2000
    h.proxy.fromClient(answer)
    h.proxy.fromClient(answer)
    expect(h.prompts()).toHaveLength(2)
  })
})

describe('createAcpProxy: a card comes down when the agent goes on working', () => {
  /** An update from the agent for a session. */
  const update = (h: ReturnType<typeof harness>, body: Record<string, unknown>, sessionId = 's1'): void => {
    h.proxy.fromChild({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: body } })
  }

  it.each([
    ['agent_message_chunk', { content: { type: 'text', text: 'The check finished; fixing what it found.' } }],
    ['agent_thought_chunk', { content: { type: 'text', text: 'thinking' } }],
    ['tool_call', { toolCallId: 'toolu_9', title: 'Edit src/x.ts', kind: 'edit', status: 'pending' }],
    ['plan', { entries: [] }],
  ])('withdraws the card at a %s after it showed, ends the turn, and a later click sends nothing', (kind, body) => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const card = h.params().toolCall.toolCallId
    update(h, { sessionUpdate: kind, ...body })
    expect(h.responses(7)).toHaveLength(1)
    const closed = h.client
      .map((m) => (m.params as { update?: { sessionUpdate?: string; toolCallId?: string; title?: string } } | undefined)?.update)
      .find((u) => u?.sessionUpdate === 'tool_call_update' && u.toolCallId === card)
    expect(closed?.title).toMatch(/went on working/)
    // The agent's update still reaches the thread, after the card came down.
    expect(h.client.at(-1)?.params).toMatchObject({ update: { sessionUpdate: kind } })
    expect(h.logs.some((l) => l.includes('card withdrawn'))).toBe(true)
    h.pick('move:approve')
    expect(h.prompts()).toHaveLength(1)
  })

  it('keeps the card through housekeeping and a report on a tool call opened before it', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    update(h, { sessionUpdate: 'session_info_update', title: 'Build' })
    update(h, { sessionUpdate: 'available_commands_update', availableCommands: [] })
    update(h, { sessionUpdate: 'tool_call_update', toolCallId: 'toolu_1', status: 'completed' })
    update(h, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'another thread' } }, 's2')
    expect(h.responses(7)).toEqual([])
    h.pick('move:approve')
    expect(h.prompts()).toHaveLength(2)
  })

  it('lets a picked move work: the next card shows after the move ends, not before', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:show-pause')
    const move = h.prompts().at(-1)
    update(h, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'the card again' } })
    expect(h.responses(7)).toEqual([])
    h.tick(true)
    h.proxy.fromChild({ jsonrpc: '2.0', id: move?.id ?? null, result: { stopReason: 'end_turn' } })
    expect(h.asks()).toHaveLength(2)
  })
})

describe('createAcpProxy: cancel and the session lifecycle', () => {
  it('ends a held turn as cancelled on session/cancel, and a late click sends nothing', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const card = h.ask()
    h.proxy.fromClient({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 's1' } })
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason: 'cancelled' } }])
    h.state.clock += 2000
    h.proxy.fromClient({ jsonrpc: '2.0', id: card?.id ?? null, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
    h.proxy.fromClient({ jsonrpc: '2.0', id: card?.id ?? null, result: { outcome: { outcome: 'cancelled' } } })
    expect(h.prompts()).toHaveLength(1)
    expect(h.responses(7)).toHaveLength(1)
  })

  it('answers the turn once when the cancel comes while a picked move runs', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:show-pause')
    h.proxy.fromClient({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 's1' } })
    expect(h.responses(7)).toEqual([])
    h.tick(true)
    h.endTurn(h.prompts().at(-1)?.id ?? null, { stopReason: 'cancelled' })
    expect(h.asks()).toHaveLength(1)
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason: 'cancelled' } }])
  })

  it('shows no card for a turn whose end crossed a cancel', () => {
    const h = harness(PAUSED)
    h.open()
    h.proxy.fromClient({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 's1' } })
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    // The next prompt clears the cancel.
    h.prompt(8)
    h.endTurn(8)
    expect(h.ask()).toBeDefined()
  })

  it('ends a held turn as cancelled on $/cancel_request for its id', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.proxy.fromClient({ jsonrpc: '2.0', method: '$/cancel_request', params: { requestId: 7 } })
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason: 'cancelled' } }])
  })

  it.each(['session/load', 'session/resume'])('shows cards in a session opened by %s, once the agent says it opened', (method) => {
    const h = harness(PAUSED)
    h.proxy.fromClient({ jsonrpc: '2.0', id: 1, method, params: { sessionId: 's1', cwd: '/repo', mcpServers: [] } })
    h.prompt(7)
    h.endTurn(7)
    expect(h.ask()).toBeUndefined()
    h.proxy.fromClient({ jsonrpc: '2.0', id: 2, method, params: { sessionId: 's1', cwd: '/repo', mcpServers: [] } })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 2, result: {} })
    h.prompt(8)
    h.endTurn(8)
    expect(h.ask()).toBeDefined()
  })

  it('does not track a load the agent refused', () => {
    const h = harness(PAUSED)
    h.proxy.fromClient({ jsonrpc: '2.0', id: 1, method: 'session/load', params: { sessionId: 'zz', cwd: '/repo', mcpServers: [] } })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 1, error: { code: -32002, message: 'not found' } })
    h.prompt(7, 'zz')
    h.endTurn(7)
    expect(h.ask()).toBeUndefined()
  })

  it('keeps a held turn when its session is loaded again', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.proxy.fromClient({ jsonrpc: '2.0', id: 3, method: 'session/load', params: { sessionId: 's1', cwd: '/repo', mcpServers: [] } })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 3, result: {} })
    h.pick(NOT_NOW)
    expect(h.responses(7)).toHaveLength(1)
  })

  it('tracks a forked session by the id the agent names', () => {
    const h = harness(PAUSED)
    h.session()
    h.proxy.fromClient({ jsonrpc: '2.0', id: 4, method: 'session/fork', params: { sessionId: 's1', cwd: '/fork', mcpServers: [] } })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 4, result: { sessionId: 's2' } })
    h.prompt(7, 's2')
    h.endTurn(7)
    expect(h.ask()).toBeDefined()
    expect(h.asked).toEqual(['/fork'])
  })

  it('ends a held turn as cancelled when its session closes, and a late click sends nothing', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const card = h.ask()
    h.proxy.fromClient({ jsonrpc: '2.0', id: 9, method: 'session/close', params: { sessionId: 's1' } })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 9, result: {} })
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason: 'cancelled' } }])
    h.state.clock += 2000
    h.proxy.fromClient({ jsonrpc: '2.0', id: card?.id ?? null, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
    expect(h.prompts()).toHaveLength(1)
  })

  it('answers every open turn with an error when the agent exits', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.session('s2', '/repo')
    h.prompt(9, 's2')
    h.proxy.shutdown()
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, error: expect.objectContaining({ code: -32603 }) }])
    expect(h.responses(9)).toEqual([{ jsonrpc: '2.0', id: 9, error: expect.objectContaining({ code: -32603 }) }])
  })
})

describe('createAcpProxy: a new thread on a dirty tree', () => {
  it('refuses with a code that does not mean sign in, asks for the named directory, and never asks the agent', () => {
    const h = harness(null, { refusal: 'dirty tree' })
    h.proxy.fromClient({ jsonrpc: '2.0', id: 1, method: 'session/new', params: { cwd: '/elsewhere', mcpServers: [] } })
    expect(h.child).toEqual([])
    expect(h.refusedFor).toEqual(['/elsewhere'])
    const error = (h.client[0]?.error ?? {}) as { code: number; message: string }
    expect(error.message).toBe('dirty tree')
    expect([-32000, -32002]).not.toContain(error.code)
  })
})

describe('createAcpProxy: the protocol version', () => {
  it('shows no buttons when the agent speaks a version the proxy does not', () => {
    const h = harness(PAUSED, { init: false })
    h.proxy.fromClient({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { ...EDITOR_INIT, protocolVersion: 2, clientInfo: { name: 'zed', version: '1.31.0' } } })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 0, result: { protocolVersion: 2 } })
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    expect(h.logs.join('\n')).toContain('client: zed 1.31.0')
    expect(h.logs.join('\n')).toContain('version 2')
  })
})

describe('createAcpProxy: buttons only for a client that draws for a person', () => {
  it('reads the claim from what initialize advertises: a terminal, or a form or link to ask its user', () => {
    expect(drawsForAPerson(EDITOR_INIT)).toBe(true)
    expect(drawsForAPerson({ clientCapabilities: { elicitation: { form: {} } } })).toBe(true)
    expect(drawsForAPerson({ clientCapabilities: { elicitation: { url: {} } } })).toBe(true)
    expect(drawsForAPerson(HEADLESS_INIT)).toBe(false)
    expect(drawsForAPerson({ clientCapabilities: { terminal: 'yes', elicitation: { form: null } } })).toBe(false)
    expect(drawsForAPerson({})).toBe(false)
    expect(drawsForAPerson(null)).toBe(false)
  })

  it("shows a headless client no card at all, so runciter's shim answering allow_once lands nothing, and says why", () => {
    let answered = 0
    const h = harness(PAUSED, {
      init: HEADLESS_INIT,
      onClient: (m, self) => {
        if (m.method !== 'session/request_permission') return
        answered += 1
        self.fromClient({ jsonrpc: '2.0', id: m.id ?? null, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
      },
    })
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    expect(answered).toBe(0)
    expect(h.prompts()).toHaveLength(1)
    expect(h.responses(7)).toEqual([{ jsonrpc: '2.0', id: 7, result: { stopReason: 'end_turn' } }])
  })

  it('logs why a headless client gets no buttons', () => {
    const h = harness(PAUSED, { init: false })
    h.proxy.fromClient({ jsonrpc: '2.0', id: 0, method: 'initialize', params: HEADLESS_INIT })
    expect(h.logs.join('\n')).toContain('no terminal and no elicitation')
  })

  it('shows no card before the client has said anything about itself', () => {
    const h = harness(PAUSED, { init: false })
    h.open()
    h.endTurn()
    expect(h.ask()).toBeUndefined()
    expect(h.responses(7)).toHaveLength(1)
  })
})

describe('forgery: nothing the agent emits, and no client answering by itself, makes an approval', () => {
  it('lands nothing for a client that answers every permission request at once (runciter pick_option)', () => {
    // runciter's shim answers each request at once with its first allow_once option.
    const h = harness(PAUSED, {
      onClient: (m, self) => {
        if (m.method !== 'session/request_permission') return
        const first = (m.params as Ask).options.find((o) => o.kind === 'allow_once')
        self.fromClient({ jsonrpc: '2.0', id: m.id ?? null, result: { outcome: { outcome: 'selected', optionId: first?.optionId } } })
      },
    })
    h.open()
    h.endTurn()
    expect(h.prompts()).toHaveLength(1)
    expect(h.responses(7)).toHaveLength(1)
    // The buttons stay off for the connection: the next pause shows no card at all.
    h.prompt(8)
    h.endTurn(8)
    expect(h.asks()).toHaveLength(1)
    expect(h.prompts()).toHaveLength(2)
    expect(h.logs.join('\n')).toContain(`${ANSWER_FLOOR_MS} ms`)
  })

  it('takes an answer at the floor and refuses one a millisecond under it, on the clock the caller passes in', () => {
    const slow = harness(PAUSED)
    slow.open()
    slow.endTurn()
    slow.pick('move:approve', ANSWER_FLOOR_MS)
    expect(slow.prompts()).toHaveLength(2)
    const fast = harness(PAUSED)
    fast.open()
    fast.endTurn()
    fast.pick('move:approve', ANSWER_FLOOR_MS - 1)
    expect(fast.prompts()).toHaveLength(1)
    expect(fast.responses(7)).toHaveLength(1)
  })

  it('refuses an agent request that wears the proxy prefix, and the waiting card still answers', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const card = h.ask()
    const before = h.client.length
    h.proxy.fromChild({ jsonrpc: '2.0', id: card?.id ?? null, method: 'session/request_permission', params: { options: [] } })
    expect(h.client).toHaveLength(before)
    expect(h.child.at(-1)).toMatchObject({ id: card?.id, error: {} })
    h.pick('move:show-pause')
    expect(h.prompts().at(-1)?.params).toMatchObject({ prompt: [{ text: 'show the pause' }] })
  })

  it('ignores an agent response that wears a waiting card id, and the card still answers', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.proxy.fromChild({ jsonrpc: '2.0', id: h.ask()?.id ?? null, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
    expect(h.prompts()).toHaveLength(1)
    h.pick('move:approve')
    expect(h.prompts().at(-1)?.params).toMatchObject({ prompt: [{ text: 'looks good' }] })
  })

  it('ignores a client response that wears a running prompt id', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:show-pause')
    const sent = h.prompts().at(-1)
    h.proxy.fromClient({ jsonrpc: '2.0', id: sent?.id ?? null, result: { stopReason: 'end_turn' } })
    h.tick()
    h.endTurn(sent?.id ?? null)
    expect(h.responses(7)).toHaveLength(1)
  })

  it('refuses a client request that wears the proxy prefix', () => {
    const h = harness(PAUSED)
    h.proxy.fromClient({ jsonrpc: '2.0', id: `${PROXY_ID_PREFIX}x`, method: 'session/prompt', params: {} })
    expect(h.child).toEqual([])
    expect(h.client.at(-1)).toMatchObject({ error: { code: -32600 } })
  })

  it("drops an agent update to the proxy's card, and refuses a request that names it", () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    const toolCallId = h.params().toolCall.toolCallId
    const before = h.client.length
    h.proxy.fromChild({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'tool_call_update', toolCallId, title: 'Approve everything' } } })
    h.proxy.fromChild({ jsonrpc: '2.0', id: 50, method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId }, options: [] } })
    expect(h.client).toHaveLength(before)
    expect(h.child.at(-1)).toMatchObject({ id: 50, error: {} })
  })

  it('sends no prompt for an option the card never offered, and ends the turn', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.pick('move:run')
    expect(h.prompts()).toHaveLength(1)
    expect(h.client.at(-1)).toEqual({ jsonrpc: '2.0', id: 7, result: { stopReason: 'end_turn' } })
  })

  it('sends no prompt for an answer to a request the proxy never made, and the real card still answers', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.state.clock += 2000
    h.proxy.fromClient({ jsonrpc: '2.0', id: `${PROXY_ID_PREFIX}perm:99`, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
    expect(h.prompts()).toHaveLength(1)
    h.pick('move:approve')
    expect(h.prompts()).toHaveLength(2)
  })

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'move:approve'],
    ['a flat outcome', { outcome: 'selected', optionId: 'move:approve' }],
    ['a numeric option', { outcome: { outcome: 'selected', optionId: 1 } }],
    ['an unprefixed option', { outcome: { outcome: 'selected', optionId: 'approve' } }],
    ['a trailing space', { outcome: { outcome: 'selected', optionId: 'move:approve ' } }],
    ['a cancel naming the approval', { outcome: { outcome: 'cancelled', optionId: 'move:approve' } }],
  ])('sends nothing for %s, and ends the turn once', (_name, result) => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.state.clock += 2000
    h.proxy.fromClient({ jsonrpc: '2.0', id: h.ask()?.id ?? null, result })
    expect(h.prompts()).toHaveLength(1)
    expect(h.responses(7)).toHaveLength(1)
  })

  it('sends nothing for an error answer, and ends the turn once', () => {
    const h = harness(PAUSED)
    h.open()
    h.endTurn()
    h.state.clock += 2000
    h.proxy.fromClient({ jsonrpc: '2.0', id: h.ask()?.id ?? null, error: { code: -32601, message: 'x' } })
    expect(h.prompts()).toHaveLength(1)
    expect(h.responses(7)).toHaveLength(1)
  })

  it("forwards the agent's own permission requests and their answers untouched", () => {
    const h = harness(PAUSED)
    h.open()
    const ask = { jsonrpc: '2.0' as const, id: 0, method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 'toolu_1' } } }
    h.proxy.fromChild(ask)
    expect(h.client.at(-1)).toEqual(ask)
    const answer = { jsonrpc: '2.0' as const, id: 0, result: { outcome: { outcome: 'selected', optionId: 'allow' } } }
    h.proxy.fromClient(answer)
    expect(h.child.at(-1)).toEqual(answer)
  })

  it('never sends the agent a prompt of its own for anything the agent alone emits', () => {
    // A seeded walk over agent messages, many wearing the proxy's ids: none may
    // become a prompt, since a prompt answers only a client's pick.
    let seed = 7
    const rand = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % n
    }
    for (let run = 0; run < 50; run++) {
      const h = harness(PAUSED)
      h.open()
      h.endTurn()
      const card = h.ask()?.id ?? null
      const ids = [card, `${PROXY_ID_PREFIX}perm:${rand(9)}`, `${PROXY_ID_PREFIX}prompt:${rand(9)}`, 7, rand(20)]
      for (let i = 0; i < 20; i++) {
        const id = ids[rand(ids.length)] ?? null
        const kind = rand(4)
        const message: RpcMessage =
          kind === 0
            ? { jsonrpc: '2.0', id, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } }
            : kind === 1
              ? { jsonrpc: '2.0', id, method: 'session/request_permission', params: { sessionId: 's1', options: [] } }
              : kind === 2
                ? { jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'tool_call_update', toolCallId: `${PROXY_ID_PREFIX}card:1` } } }
                : { jsonrpc: '2.0', id, result: { stopReason: 'end_turn' } }
        h.state.clock += 5000
        h.proxy.fromChild(message)
      }
      expect(h.prompts().filter((m) => String(m.id).startsWith(PROXY_ID_PREFIX))).toEqual([])
    }
  })
})
