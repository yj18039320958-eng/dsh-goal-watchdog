import test from 'node:test'
import assert from 'node:assert/strict'
import { createGoalWatchdog, normalizeSessionIds } from '../watchdog.js'

function timers() {
  let next = 0
  const pending = new Map()
  return {
    setTimeout(callback) { const id = ++next; pending.set(id, callback); return id },
    clearTimeout(id) { pending.delete(id) },
    runAll() {
      for (const [id, callback] of [...pending]) {
        pending.delete(id)
        callback()
      }
    },
    get size() { return pending.size },
  }
}

function fixture(initialGoal, options = {}) {
  const agent = { id: 'session-1', status: 'idle' }
  let goal = initialGoal
  const calls = []
  const clock = timers()
  const ctx = {
    agents: { get: (id) => id === agent.id ? agent : undefined },
    goals: {
      get: () => goal,
      resume(receivedAgent, ref) {
        calls.push({ agent: receivedAgent, ref })
        goal = { ...goal, ...ref, revision: goal.revision + 1, phase: 'active', activation: 'armed' }
        return goal
      },
    },
    logger: { info() {}, warn() {} },
  }
  const watchdog = createGoalWatchdog(ctx, options.protectedIds ?? [agent.id], {
    delayMs: 0,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    now: () => 12345,
  })
  return { agent, ctx, calls, clock, watchdog, setGoal: (next) => { goal = next } }
}

const goal = (overrides = {}) => ({
  id: 'goal-1', revision: 3, objective: 'finish the work', phase: 'active',
  activation: 'disarmed', roundsStarted: 2, maxGoalRounds: 8,
  createdAt: 1, updatedAt: 2, ...overrides,
})

test('normalizes protected session ids', () => {
  assert.deepEqual(normalizeSessionIds([' a ', 'a', '', null, 'b']), ['a', 'b'])
  assert.deepEqual(normalizeSessionIds('not-an-array'), [])
})

test('resumes a stopped protected Goal with its exact current ref', () => {
  const f = fixture(goal())
  f.watchdog.handleStatus(f.agent, 'idle')
  assert.equal(f.clock.size, 1)
  f.clock.runAll()
  assert.deepEqual(f.calls, [{ agent: f.agent, ref: { id: 'goal-1', revision: 3 } }])
  assert.equal(f.watchdog.snapshot(f.agent.id).lastResumeAt, 12345)
  f.watchdog.dispose()
})

for (const phase of ['paused', 'blocked']) {
  test(`resumes a ${phase} Goal because it is not complete`, () => {
    const f = fixture(goal({ phase }))
    f.watchdog.schedule(f.agent)
    f.clock.runAll()
    assert.equal(f.calls.length, 1)
    f.watchdog.dispose()
  })
}

for (const [name, state] of [
  ['complete', goal({ phase: 'complete' })],
  ['already armed', goal({ activation: 'armed' })],
  ['round exhausted', goal({ roundsStarted: 8, maxGoalRounds: 8 })],
]) {
  test(`does not resume: ${name}`, () => {
    const f = fixture(state)
    f.watchdog.schedule(f.agent)
    f.clock.runAll()
    assert.equal(f.calls.length, 0)
    f.watchdog.dispose()
  })
}

test('does not schedule an unprotected session', () => {
  const f = fixture(goal(), { protectedIds: [] })
  f.watchdog.schedule(f.agent)
  assert.equal(f.clock.size, 0)
  assert.equal(f.calls.length, 0)
  f.watchdog.dispose()
})

test('waits for idle and coalesces repeated idle events', () => {
  const f = fixture(goal())
  f.agent.status = 'running'
  f.watchdog.handleStatus(f.agent, 'running')
  assert.equal(f.clock.size, 0)
  f.agent.status = 'idle'
  f.watchdog.handleStatus(f.agent, 'idle')
  f.watchdog.handleStatus(f.agent, 'idle')
  assert.equal(f.clock.size, 1)
  f.clock.runAll()
  assert.equal(f.calls.length, 1)
  f.watchdog.dispose()
})

test('reads a fresh revision when the timer fires', () => {
  const f = fixture(goal())
  f.watchdog.schedule(f.agent)
  f.setGoal(goal({ revision: 9, phase: 'paused' }))
  f.clock.runAll()
  assert.deepEqual(f.calls[0].ref, { id: 'goal-1', revision: 9 })
  f.watchdog.dispose()
})

test('dispose cancels a pending resume', () => {
  const f = fixture(goal())
  f.watchdog.schedule(f.agent)
  f.watchdog.dispose()
  f.clock.runAll()
  assert.equal(f.calls.length, 0)
})

test('resume failures are retained for the Settings row without throwing', () => {
  const f = fixture(goal())
  f.ctx.goals.resume = () => { throw new Error('stale test') }
  f.watchdog.schedule(f.agent)
  assert.doesNotThrow(() => f.clock.runAll())
  assert.equal(f.watchdog.snapshot(f.agent.id).lastError, 'stale test')
  f.watchdog.dispose()
})
