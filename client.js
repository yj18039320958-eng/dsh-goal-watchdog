window.__ModuleLoader__.load({
  id: 'dsh-goal-watchdog',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useState } = React
    const PKG = 'dsh-goal-watchdog'
    const NS = 'dsh-goal-watchdog'

    const zh = {
      nav: 'Goal 看门狗',
      title: 'Goal 自动续跑',
      description: '选择要保护的 Goal 会话。任务停止而 Goal 尚未完成时，自动 goals.resume，让内置续轮驱动继续执行。',
      warning: '暂停和阻塞也会自动恢复；要真正停止，请先关闭该会话的保护。已完成或轮次耗尽的 Goal 不续跑。',
      refresh: '刷新列表',
      loading: '正在读取 Goal 会话…',
      empty: '当前没有带 Goal 的会话。先在会话中创建 Goal，再回来点击“刷新列表”。',
      unavailable: '看门狗宿主服务尚未连接。请确认插件已启用，然后重试。',
      retry: '重试连接',
      protected: '已保护',
      unprotected: '未保护',
      protect: '保护此会话',
      unprotect: '取消保护此会话',
      running: '运行中',
      idle: '已停止',
      cold: '未加载',
      complete: '已完成 · 不续跑',
      exhausted: '轮次已用尽',
      active: '进行中',
      paused: '已暂停',
      blocked: '已阻塞',
      rounds: '轮次 {used} / {max}',
      enabled: '已开启保护；若会话已停止，将自动续跑。',
      disabled: '已关闭保护；不会再自动续跑。',
      failed: '操作失败：{message}',
      loadFailed: '读取失败：{message}',
      lastResume: '最近自动续跑 {time}',
      pending: '已安排续跑检查',
      session: '会话 {id}',
      fallbackTitle: 'Goal 会话',
      summary: '{protected} / {total} 个会话受保护',
      inactiveHint: '该会话当前没有可续跑的 Goal；保护在之后新建 Goal 时仍然有效。',
      refreshed: '已更新 {time}',
    }
    const en = {
      nav: 'Goal watchdog',
      title: 'Goal Watchdog',
      description: 'Choose Goal-bearing sessions to protect. When work stops before the Goal completes, goals.resume lets the shipped round driver continue it.',
      warning: 'Paused and blocked Goals also resume. Disable protection to stay stopped. Completed Goals and exhausted round budgets never resume.',
      refresh: 'Refresh list',
      loading: 'Reading Goal sessions…',
      empty: 'No Goal-bearing sessions found. Create a Goal in a session, then choose “Refresh list”.',
      unavailable: 'The watchdog Host service is not connected. Enable the plugin, then retry.',
      retry: 'Retry connection',
      protected: 'Protected',
      unprotected: 'Not protected',
      protect: 'Protect this session',
      unprotect: 'Stop protecting this session',
      running: 'Running',
      idle: 'Stopped',
      cold: 'Not loaded',
      complete: 'Complete · no resume',
      exhausted: 'Round budget exhausted',
      active: 'Active',
      paused: 'Paused',
      blocked: 'Blocked',
      rounds: 'Rounds {used} / {max}',
      enabled: 'Protection enabled; a stopped session will resume automatically.',
      disabled: 'Protection disabled; this session will not resume automatically.',
      failed: 'Operation failed: {message}',
      loadFailed: 'Read failed: {message}',
      lastResume: 'Last automatic resume {time}',
      pending: 'Resume check scheduled',
      session: 'Session {id}',
      fallbackTitle: 'Goal session',
      summary: '{protected} of {total} sessions protected',
      inactiveHint: 'This session has no resumable Goal right now; protection still applies to a newly created Goal.',
      refreshed: 'Refreshed {time}',
    }

    function desc(method, params = []) {
      return {
        id: `${PKG}#goalWatchdog/${method}`,
        service: 'goalWatchdog',
        namespace: 'goalWatchdog',
        method,
        invocation: { kind: 'direct' },
        parameters: params.map((param) => ({
          name: param.name,
          wire: param.name,
          source: 'json',
          codec: {
            mode: 'strict',
            typeSymbol: `${PKG}/types#${param.type}`,
            create: () => ({
              parse(value) {
                if (param.type === 'string' && typeof value !== 'string') throw new TypeError('expected a string')
                if (param.type === 'boolean' && typeof value !== 'boolean') throw new TypeError('expected a boolean')
                return value
              },
            }),
          },
        })),
        result: {
          mode: 'strict',
          typeSymbol: `${PKG}/types#${method}.result`,
          create: () => ({ parse: (value) => value }),
        },
      }
    }

    const MOUNT = {
      package: PKG,
      descriptors: [
        desc('list'),
        desc('setProtected', [
          { name: 'sessionId', type: 'string' },
          { name: 'protected', type: 'boolean' },
        ]),
      ],
    }

    let hostCtx
    let mountPromise = Promise.resolve()

    function api() {
      const candidate = hostCtx?.get('remote.goalWatchdog')
      return candidate && typeof candidate.list === 'function' && typeof candidate.setProtected === 'function'
        ? candidate
        : undefined
    }

    function unwrap(value) {
      if (value && value.ok === true) return value.value
      if (value && value.error) throw new Error(value.error.message ?? String(value.error))
      return value
    }

    function useLocaleTick(locale) {
      const [, setTick] = useState(0)
      useEffect(() => locale.subscribe(() => setTick((tick) => tick + 1)), [locale])
    }

    function makeT(locale) {
      let translate
      try { translate = locale.bind(NS) } catch { translate = undefined }
      const active = String(locale.getLocale().active || 'en').toLowerCase()
      const fallback = active.startsWith('zh') ? zh : en
      return (key, vars = {}) => {
        let text
        try { text = translate?.(key, vars) } catch { text = undefined }
        if (typeof text !== 'string' || text.length === 0 || text === key) text = fallback[key] ?? key
        for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value))
        return text
      }
    }

    function WatchdogGlyph({ size = 18 }) {
      return h('svg', {
        viewBox: '0 0 36 36', width: size, height: size, fill: 'none', 'aria-hidden': true,
        style: { display: 'block', flexShrink: 0 },
      },
        h('path', {
          d: 'M18 4.5 29 8.7v8.1c0 7.1-4.4 11.8-11 14.7-6.6-2.9-11-7.6-11-14.7V8.7L18 4.5Z',
          stroke: 'currentColor', strokeWidth: 2.2, strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M23.8 13.4a7 7 0 1 0 1 7.2M23.8 13.4v5h-5',
          stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round',
        }))
    }

    function Switch({ checked, disabled, label, onToggle }) {
      // The outer button supplies a comfortable tap target; the inner span
      // keeps the visual track at its original size.
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label,
        disabled, onClick: onToggle,
        style: {
          display: 'inline-flex', alignItems: 'center', padding: '11px 2px', minHeight: 44,
          border: 'none', background: 'transparent', cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.55 : 1, flexShrink: 0,
        },
      }, h('span', {
        'aria-hidden': true,
        style: {
          position: 'relative', display: 'block', width: 40, height: 22, boxSizing: 'border-box',
          borderRadius: 999, border: '1px solid var(--dsw-alias-border-l2)',
          background: checked ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-bg-layer-2)',
        },
      }, h('span', {
        'aria-hidden': true,
        style: {
          position: 'absolute', top: 2, left: checked ? 20 : 2, width: 16, height: 16,
          borderRadius: '50%', background: 'var(--dsw-alias-bg-layer-1)',
          border: '1px solid var(--dsw-alias-border-l1)', boxSizing: 'border-box',
          transition: 'left 120ms ease',
        },
      })))
    }

    function Badge({ children, tone = 'neutral' }) {
      const color = tone === 'success'
        ? 'var(--dsw-alias-state-success-primary)'
        : tone === 'warning'
          ? 'var(--dsw-alias-state-warn-primary)'
          : tone === 'error'
            ? 'var(--dsw-alias-state-error-primary)'
            : 'var(--dsw-alias-label-secondary)'
      return h('span', {
        style: {
          display: 'inline-flex', alignItems: 'center', minHeight: 22, padding: '1px 7px',
          borderRadius: 6, border: '1px solid var(--dsw-alias-border-l1)',
          color, fontSize: 11, lineHeight: 1.4, whiteSpace: 'nowrap',
        },
      }, children)
    }

    // Keep the last successful snapshot at module scope so reopening the
    // Settings section shows stale data immediately while a background refresh
    // runs, instead of flashing an empty/loading state.
    /** @type {{ items: any[], refreshedAt: number } | undefined} */
    let cachedSnapshot

    function GoalWatchdogSection() {
      const locale = hostCtx.locale
      useLocaleTick(locale)
      const t = useMemo(() => makeT(locale), [locale, locale.getLocale().active])
      const [reloadKey, setReloadKey] = useState(0)
      const [state, setState] = useState(() => ({
        loading: true,
        items: cachedSnapshot?.items ?? [],
        error: null,
        refreshedAt: cachedSnapshot?.refreshedAt,
      }))
      const [busyId, setBusyId] = useState(undefined)
      const [notice, setNotice] = useState(null)

      const refresh = useCallback(() => setReloadKey((key) => key + 1), [])
      useEffect(() => {
        let live = true
        // Keep existing rows visible during refresh (stale-while-revalidate).
        setState((current) => ({ ...current, loading: true, error: null }))
        Promise.resolve(mountPromise)
          .then(async () => {
            const remote = api()
            if (remote === undefined) throw new Error(t('unavailable'))
            return unwrap(await remote.list())
          })
          .then((snapshot) => {
            if (!live) return
            const items = Array.isArray(snapshot?.items) ? snapshot.items : []
            const refreshedAt = Date.now()
            cachedSnapshot = { items, refreshedAt }
            setState({ loading: false, items, error: null, refreshedAt })
          })
          .catch((error) => {
            if (!live) return
            setState((current) => ({ ...current, loading: false, error: String(error?.message ?? error) }))
          })
        return () => { live = false }
      }, [reloadKey])

      async function toggle(row) {
        if (busyId !== undefined) return
        const next = !row.protected
        setBusyId(row.sessionId)
        setNotice(null)
        try {
          const remote = api()
          if (remote === undefined) throw new Error(t('unavailable'))
          await mountPromise
          unwrap(await remote.setProtected(row.sessionId, next))
          setState((current) => {
            const items = current.items.map((item) => item.sessionId === row.sessionId ? { ...item, protected: next } : item)
            if (current.refreshedAt !== undefined) cachedSnapshot = { items, refreshedAt: current.refreshedAt }
            return { ...current, items }
          })
          setNotice({ kind: 'success', text: next ? t('enabled') : t('disabled') })
          refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: t('failed', { message: String(error?.message ?? error) }) })
        } finally {
          setBusyId(undefined)
        }
      }

      const protectedCount = state.items.filter((item) => item.protected).length
      const colors = {
        text: 'var(--dsw-alias-label-primary)',
        secondary: 'var(--dsw-alias-label-secondary)',
        border: 'var(--dsw-alias-border-l1)',
        surface: 'var(--dsw-alias-bg-layer-1)',
        accent: 'var(--dsw-alias-brand-primary)',
        error: 'var(--dsw-alias-state-error-primary)',
        success: 'var(--dsw-alias-state-success-primary)',
      }
      const buttonStyle = {
        padding: '6px 12px', borderRadius: 8, border: `1px solid ${colors.border}`,
        background: 'transparent', color: colors.text, fontSize: 12, cursor: 'pointer',
      }

      return h('div', {
        style: {
          width: '100%', maxWidth: 780, boxSizing: 'border-box', padding: '4px 0 28px',
          color: colors.text, fontSize: 13, lineHeight: 1.55,
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 } },
          h('div', { style: { color: colors.accent, marginTop: 2 } }, h(WatchdogGlyph, { size: 24 })),
          h('div', null,
            h('div', { style: { fontSize: 18, fontWeight: 650, lineHeight: 1.35 } }, t('title')),
            h('div', { style: { color: colors.secondary, marginTop: 4 } }, t('description')))),
        h('div', {
          role: 'note',
          style: {
            margin: '14px 0', padding: '10px 12px', borderRadius: 8,
            border: `1px solid ${colors.border}`, background: 'var(--dsw-alias-bg-layer-2)',
            color: colors.secondary, fontSize: 12,
          },
        }, t('warning')),
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 } },
          h('span', { style: { color: colors.secondary, fontSize: 12 } },
            [
              t('summary', { protected: protectedCount, total: state.items.length }),
              state.refreshedAt !== undefined
                ? [' · ', t('refreshed', { time: new Date(state.refreshedAt).toLocaleTimeString() })]
                : null,
            ]),
          h('button', { type: 'button', onClick: refresh, disabled: state.loading, style: buttonStyle },
            state.error ? t('retry') : t('refresh'))),
        state.loading && state.items.length === 0 && h('div', { role: 'status', style: { color: colors.secondary, padding: '18px 0' } }, t('loading')),
        state.error && h('div', {
          role: 'alert',
          style: { marginBottom: 12, padding: '10px 12px', borderRadius: 8, border: `1px solid ${colors.error}`, color: colors.error },
        }, state.error === t('unavailable') ? state.error : t('loadFailed', { message: state.error })),
        !state.loading && !state.error && state.items.length === 0 && h('div', {
          style: { padding: '24px 0', color: colors.secondary, textAlign: 'center', borderTop: `1px solid ${colors.border}` },
        }, t('empty')),
        h('div', { style: { display: 'grid', gap: 10 } },
          state.items.map((row) => {
            const completed = row.phase === 'complete'
            const exhausted = Number(row.roundsStarted) >= Number(row.maxGoalRounds)
            const title = row.title || t('fallbackTitle')
            const phaseText = completed ? t('complete') : exhausted ? t('exhausted') : t(row.phase) || row.phase
            return h('article', {
              key: row.sessionId,
              style: {
                display: 'flex', gap: 14, alignItems: 'flex-start', padding: '13px 14px',
                borderRadius: 10, border: `1px solid ${colors.border}`, background: colors.surface,
              },
            },
              h('div', { style: { minWidth: 0, flex: 1 } },
                h('div', { style: { fontWeight: 600, overflowWrap: 'anywhere' } }, title),
                h('div', {
                  style: {
                    color: colors.secondary, fontSize: 12, marginTop: 4,
                    display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                  },
                }, row.objective),
                h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 9 } },
                  h(Badge, { tone: row.protected ? 'success' : 'neutral' }, row.protected ? t('protected') : t('unprotected')),
                  h(Badge, null, row.running ? t('running') : row.live ? t('idle') : t('cold')),
                  h(Badge, { tone: completed ? 'success' : exhausted ? 'warning' : 'neutral' }, phaseText),
                  h(Badge, null, t('rounds', { used: row.roundsStarted, max: row.maxGoalRounds }))),
                h('div', {
                  title: row.sessionId,
                  style: { marginTop: 8, color: colors.secondary, fontSize: 11, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis' },
                }, t('session', { id: row.sessionId })),
                row.pending && h('div', { style: { color: colors.secondary, fontSize: 11, marginTop: 5 } }, t('pending')),
                row.lastResumeAt && h('div', { style: { color: colors.secondary, fontSize: 11, marginTop: 5 } },
                  t('lastResume', { time: new Date(row.lastResumeAt).toLocaleString() })),
                (completed || exhausted) && h('div', { style: { color: colors.secondary, fontSize: 11, marginTop: 5, overflowWrap: 'anywhere' } }, t('inactiveHint')),
                row.lastError && h('div', { role: 'status', style: { color: colors.error, fontSize: 11, marginTop: 5, overflowWrap: 'anywhere' } }, row.lastError)),
              h('div', { style: { paddingTop: 2 } }, h(Switch, {
                checked: row.protected === true,
                disabled: busyId !== undefined,
                label: row.protected ? t('unprotect') : t('protect'),
                onToggle: () => toggle(row),
              })))
          })),
        notice && h('div', {
          role: 'status',
          style: { marginTop: 12, fontSize: 12, color: notice.kind === 'error' ? colors.error : colors.success },
        }, notice.text))
    }

    return {
      inject: ['slots', 'locale', 'remote'],
      apply(ctx) {
        hostCtx = ctx
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-goal-watchdog.locale')
        const navLabel = () => {
          const active = String(ctx.locale.getLocale().active || 'en').toLowerCase()
          return active.startsWith('zh') ? zh.nav : en.nav
        }
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'dsh-goal-watchdog', order: 22,
          label: navLabel, locale: NS,
        }, GoalWatchdogSection)), 'dsh-goal-watchdog.settings')
        ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: 'dsh-goal-watchdog',
        }, WatchdogGlyph)), 'dsh-goal-watchdog.settings-icon')
        mountPromise = Promise.resolve(ctx.remote.$mount(MOUNT)).catch((error) => {
          try { ctx.logger.warn(`dsh-goal-watchdog: Remote mount failed: ${error?.message ?? error}`) } catch { /* no logger */ }
        })
      },
    }
  },
})
