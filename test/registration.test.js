import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { apply, goalFromProjection } from '../index.js'
import { TYPERT } from '../typert.host.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('manifest exports and files are complete', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.name, 'dsh-goal-watchdog')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  for (const file of manifest.files) {
    if (file.includes('*')) continue
    assert.ok(existsSync(path.join(root, file)), `missing declared file: ${file}`)
  }
  for (const locale of ['zh', 'en']) {
    const dict = JSON.parse(await readFile(path.join(root, 'locale', `${locale}.json`), 'utf8'))
    assert.ok(dict.meta.title)
    assert.ok(dict.meta.description)
    assert.ok(existsSync(path.join(root, dict.meta.detail)))
  }
  const icon = await readFile(path.join(root, 'icon.svg'), 'utf8')
  assert.match(icon, /width="36" height="36" viewBox="0 0 36 36"/)
  assert.doesNotMatch(icon, /<(?:script|style|image|foreignObject)\b/)
})

test('Typert manifest exposes list and setProtected in one namespace', () => {
  assert.equal(TYPERT.package, 'dsh-goal-watchdog')
  assert.deepEqual(TYPERT.invocations.map((entry) => entry.method), ['list', 'setProtected'])
  assert.ok(TYPERT.invocations.every((entry) => entry.namespace === 'goalWatchdog'))
})

test('Client registers Settings section, icon, locale and one Remote mount', async () => {
  const source = await readFile(path.join(root, 'client.js'), 'utf8')
  let definition
  const window = { __ModuleLoader__: { load(value) { definition = value } } }
  vm.runInNewContext(source, { window, console })
  assert.equal(definition.id, 'dsh-goal-watchdog')
  const React = {
    createElement() {}, useCallback() {}, useEffect() {}, useMemo() {}, useState() {},
  }
  const client = definition.factory((name) => {
    assert.equal(name, 'react')
    return React
  })
  const slots = []
  const effects = []
  let mount
  const ctx = {
    locale: {
      register: () => () => {},
      getLocale: () => ({ active: 'zh' }),
      subscribe: () => () => {},
    },
    slots: {
      inject(name, callback) { return callback() },
      register(meta) { slots.push(meta); return () => {} },
    },
    remote: { $mount(value) { mount = value; return Promise.resolve() } },
    effect(callback) { const dispose = callback(); effects.push(dispose); return dispose },
    logger: { warn() {} },
    get() { return undefined },
  }
  client.apply(ctx)
  assert.deepEqual(slots.map((entry) => entry.name), ['settings.section', 'settings.section.icon'])
  assert.ok(slots.every((entry) => entry.id === 'dsh-goal-watchdog'))
  assert.deepEqual(Array.from(mount.descriptors, (entry) => entry.method), ['list', 'setProtected'])
  assert.equal(mount.descriptors.length, 2)
  assert.doesNotMatch(source, /require\(['"]@deepseek-ai\/dsh-client/)
  for (const dispose of effects.reverse()) if (typeof dispose === 'function') dispose()
})

test('Goal summary projection is normalized', () => {
  assert.equal(goalFromProjection(null), undefined)
  assert.deepEqual(goalFromProjection({
    goal: { id: 'g1', revision: 1, phase: 'paused', objective: 'work', maxGoalRounds: 5 },
    roundsStarted: 2, createdAt: 10, updatedAt: 20,
  }), {
    id: 'g1', revision: 1, phase: 'paused', objective: 'work', maxGoalRounds: 5,
    roundsStarted: 2, createdAt: 10, updatedAt: 20,
  })
})

test('Host service lists Goal sessions and persists protection through configEditor', async () => {
  let provided
  let saved
  const disposers = []
  const summary = {
    sessionId: 'session-cold', running: false, updatedAt: 20,
    projections: { values: { goal: {
      goal: { id: 'g1', revision: 2, phase: 'paused', objective: 'persist me', maxGoalRounds: 7 },
      roundsStarted: 3, createdAt: 10, updatedAt: 20,
    } } },
  }
  const ctx = {
    fiber: { entry: { id: 'dsh-goal-watchdog' } },
    agents: { list: () => [], get: () => undefined },
    goals: { get: () => undefined },
    configEditor: {
      async edit(entry, change) { saved = change({}, { protectedSessionIds: [] }) },
    },
    sessionController: { list: async () => ({ items: [summary] }) },
    sessionQuery: {
      readTitleSnapshots: async (ids) => ids.map((sessionId) => ({
        sessionId, status: 'fulfilled', value: { title: { title: 'Protected session' } },
      })),
    },
    on: () => () => {},
    effect(callback) { const dispose = callback(); disposers.push(dispose); return dispose },
    provide(key, service) { provided = service; return () => {} },
    logger: { info() {}, warn() {} },
  }
  apply(ctx, { protectedSessionIds: [] })
  const snapshot = await provided.list()
  assert.equal(snapshot.items.length, 1)
  assert.equal(snapshot.items[0].title, 'Protected session')
  assert.equal(snapshot.items[0].phase, 'paused')
  assert.equal(snapshot.items[0].live, false)
  assert.equal(snapshot.items[0].protected, false)
  await provided.setProtected('session-cold', true)
  assert.deepEqual(saved.protectedSessionIds, ['session-cold'])
  await assert.rejects(
    provided.setProtected('session-cold', 'yes'),
    /protected must be a boolean/,
  )
  for (const dispose of disposers.reverse()) if (typeof dispose === 'function') dispose()
})
