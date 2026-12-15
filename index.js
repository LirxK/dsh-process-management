/**
 * dsh-process-management-ql — Host 入口。
 *
 * 职责（M1）：
 * - 注册一个 session projection（key: processManagement），从已提交的会话事件里
 *   派生「产出 / 来源 / 网页 / 后台任务」四类过程数据；
 * - 通过 wire.view 下发给 Client（Client 不做 folding，只消费值）；
 * - 目标与计划模式不在这里派生——它们各有原生投影（goal / plan），
 *   Client 直接读原生投影，避免第二份事实源。
 *
 * 事件依据（本机安装包 dsh-session/src/types.ts、dsh-jobs/src/types.ts）：
 * - 'tool/call'      { turn, step, callId, name, arguments(JSON 字符串) }
 * - 'job/registered' { jobId, owner, kind, label, startedAt, toolCall?: { callId, rootCallId } }
 * - 'job/settled'    JobRegisteredData + { finishedAt, status, cause, detail? }
 *
 * 设计约束：
 * - apply 是纯函数；无关事件必须返回同一 state 引用（宿主用 Object.is 比较）；
 * - 宿主只在加载缓存与下发 wire 时调用 `stateSchema.parse` / `viewSchema.parse`，
 *   因此这里用无依赖的透传 schema，避免插件被迫携带 zod（安装路径在 profile 之外，
 *   裸导入 zod 会 ERR_MODULE_NOT_FOUND）。
 */

import { existsSync } from 'node:fs'
import { isAbsolute, resolve as resolvePath } from 'node:path'

export const name = 'dsh-process-management-ql'

export const inject = ['sessionProjections']

/** 宿主只调用 parse，透传即可（数据形状由本文件的构造点保证）。 */
const passthroughSchema = { parse: (value) => value }

const DEFAULTS = {
  maxArtifacts: 60,
  maxSources: 60,
  maxPages: 60,
  maxJobs: 60,
  maxRuntime: 50,
  maxDelivered: 60,
  maxCalls: 300,
  maxPlans: 20,
  maxTodos: 50,
  writeTools: ['write', 'edit'],
  readTools: ['read'],
  pageTools: ['web_fetch', 'read_page'],
  skillTools: ['skill'],
}

const JOB_STATUSES = new Set(['running', 'stopping', 'completed', 'killed', 'failed'])

function parseArguments(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return null
  try {
    const value = JSON.parse(raw)
    return value !== null && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function firstPath(args) {
  for (const key of ['file_path', 'path', 'target_file']) {
    const value = args[key]
    if (typeof value === 'string' && value.length > 0) return value
  }
  return null
}

function firstUrl(args) {
  const value = args.url
  return typeof value === 'string' && value.startsWith('http') ? value : null
}

/** 会话 cwd（SessionHeader.cwd 为绝对路径，可能缺省）。 */
function sessionCwd(header) {
  const value = header && typeof header === 'object' ? header.cwd : undefined
  return typeof value === 'string' && value.length > 0 ? value : null
}

/**
 * 把写/读工具参数里的相对路径按会话 cwd 绝对化。
 * 参数可能是「相对 cwd 的路径」（如 client.js），不归一化会把工作区文件误判成工作区外/临时文件。
 */
function absolutizePath(value, cwd) {
  const raw = String(value === undefined || value === null ? '' : value)
  if (raw.length === 0) return raw
  if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith('\\\\') || raw.startsWith('/')) return raw
  if (typeof cwd !== 'string' || cwd.length === 0) return raw
  try {
    return resolvePath(cwd, raw)
  } catch {
    return raw
  }
}

/** 路径归一键：统一分隔符并小写，用于 Windows 下大小写/斜杠不敏感的比较。 */
function normalizePath(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/\//g, '\\')
    .toLowerCase()
}

/** 新条目进队首，超限从尾部淘汰。列表缺失（旧版缓存）时按空列表处理。 */
function pushFront(list, item, cap) {
  const base = Array.isArray(list) ? list : []
  return [item, ...base].slice(0, cap)
}

/**
 * 引用计数：同一目标再次出现时移到队首并 +1，否则作为新条目进队首。
 * 排序语义 = 最近引用在前（最近使用优先）。
 */
function bump(list, match, item, cap) {
  const base = Array.isArray(list) ? list : []
  const index = base.findIndex(match)
  if (index < 0) return pushFront(base, { ...item, count: 1 }, cap)
  const current = base[index]
  const next = [{ ...current, ...item, count: current.count + 1 }, ...base.slice(0, index), ...base.slice(index + 1)]
  return next.slice(0, cap)
}

/** 记录工具调用的轮次与步骤：callId → { turn, step }。job/registered 等事件不带轮次，靠它回查。 */
function recordCall(state, turn, step, callId, cap) {
  const calls = Array.isArray(state.calls) ? state.calls : []
  if (calls.some((entry) => entry.callId === callId)) return state
  return next(state, { calls: [{ callId, turn, step }, ...calls].slice(0, cap) })
}

/**
 * 从 exit_plan_mode 的 tool/result 判定用户裁决。宿主这里的文案是硬编码英文、不随语言
 * 本地化；匹配不上时返回 unknown，界面按「未知」兜底，绝不冒充「已批准」。
 */
function planOutcomeOf(message) {
  const parts = message && Array.isArray(message.content) ? message.content : []
  let text = ''
  for (const part of parts) {
    if (part && typeof part.text === 'string') text += part.text + '\n'
  }
  if (text.length === 0) return null
  if (message.isError === true) {
    // 用户要求优化（宿主 Keep planning）走 throw 分支；其余错误同样记为未采纳，原因由界面按「未知」展示。
    return text.includes('keep planning') ? 'rejected' : 'error'
  }
  if (text.includes('Plan approved')) return 'approved'
  if (text.includes('dismissed the plan review')) return 'dismissed'
  return 'unknown'
}

/**
 * 用户要求优化时宿主把反馈拼进报错文案：「The user chose to keep planning; their feedback: …」；
 * 没有反馈时不带这句，界面注「未附说明」。同样是硬编码英文，匹配不上就返回 null。
 */
function planFeedbackOf(message) {
  const parts = message && Array.isArray(message.content) ? message.content : []
  let text = ''
  for (const part of parts) {
    if (part && typeof part.text === 'string') text += part.text + '\n'
  }
  const match = /their feedback:\s*([\s\S]*)$/.exec(text)
  const feedback = match ? match[1].trim() : ''
  return feedback.length > 0 ? feedback : null
}

/** 按 callId 回查调用记录（轮次/步骤）。 */
function findCall(state, callId) {
  if (callId === null || callId === undefined) return null
  const calls = Array.isArray(state.calls) ? state.calls : []
  return calls.find((entry) => entry.callId === callId) ?? null
}

export function apply(ctx, config) {
  const options = { ...DEFAULTS, ...(config && typeof config === 'object' ? config : {}) }

  const definition = {
    key: 'processManagement',
    stateVersion: 13,
    stateSchema: passthroughSchema,
    init: (header, inheritedEventCount) => {
      const cwd = sessionCwd(header)
      return {
        inheritedEventCount: typeof inheritedEventCount === 'number' ? inheritedEventCount : 0,
        cwd,
        artifacts: [],
        delivered: [],
        sources: [],
        pages: [],
        jobs: [],
        skills: [],
        mcp: [],
        plans: [],
        lastTodos: null,
        currentTurn: 0,
        turnActive: false,
        lastUserAt: null,
        lastTodoWriteAt: null,
        calls: [],
        view: { cwd, artifacts: [], delivered: [], sources: [], pages: [], jobs: [], skills: [], mcp: [], plans: [], lastTodos: null, activity: null },
      }
    },
    apply: (state, event) => {
      if (typeof event.seq === 'number' && event.seq < state.inheritedEventCount) return state
      const data = event.data
      if (data === null || typeof data !== 'object') return state

      if (event.type === 'turn/start') {
        // 轮次活动事实：供 Client 判断待办快照是否已落后于当前轮。
        const turn = typeof data.turn === 'number' ? data.turn : null
        if (turn === null) return state
        return next(state, { turnActive: true, currentTurn: turn })
      }

      if (event.type === 'turn/end') {
        return state.turnActive === false ? state : next(state, { turnActive: false })
      }

      if (event.type === 'user/message') {
        const source = data.source && typeof data.source === 'object' ? data.source : null
        if (source === null) return state
        // 斜杠命令调用 Skill：宿主发 user/message(source.kind='skill-invocation', name)，
        // 不产生 tool/call；记入 Skill 行（轮次取当前轮，无步骤/调用 id），与 `skill` 工具调用同口径计数。
        if (source.kind === 'skill-invocation') {
          const skill = typeof source.name === 'string' ? source.name.trim() : ''
          if (skill.length === 0) return state
          const turn = typeof state.currentTurn === 'number' ? state.currentTurn : 0
          return next(state, {
            skills: bump(state.skills, (s) => s.name === skill, { name: skill, turn, step: null, callId: null, count: 0 }, options.maxRuntime),
          })
        }
        // 用户插话：清单快照可能因此失效，记时间交 Client 判定（只陈述事实）。
        if (source.kind !== 'user') return state
        return next(state, { lastUserAt: typeof event.time === 'number' ? event.time : null })
      }

      if (event.type === 'tool/call') {
        const turn = typeof data.turn === 'number' ? data.turn : 0
        const callId = data.callId === undefined || data.callId === null ? null : String(data.callId)
        if (callId === null) return state
        const step = typeof data.step === 'number' ? data.step : null
        // 先记录 callId → turn/step，供后台任务（job/registered 不含轮次）回查。
        // 轮次游标：todo/write 事件不带轮次，靠这里记录当前轮次。
        const tracked = next(recordCall(state, turn, step, callId, options.maxCalls), { currentTurn: turn })
        const args = parseArguments(data.arguments)
        if (args === null) return tracked

        // 计划提交：exit_plan_mode 的 tool/call 参数里就是完整计划 markdown（首行为 # 标题）。
        if (data.name === 'exit_plan_mode') {
          const planText = typeof args.plan === 'string' ? args.plan.trim() : ''
          if (planText.length === 0) return tracked
          const existing = Array.isArray(tracked.plans) ? tracked.plans : []
          if (existing.some((entry) => entry.callId === callId)) return tracked
          const heading = /^#\s+(\S[^\r\n]*)/.exec(planText)
          const title = heading ? heading[1].trim() : '未命名计划'
          return next(tracked, {
            plans: [
              { title, turn, step, callId, seq: event.seq, at: typeof event.time === 'number' ? event.time : null, outcome: null, outcomeAt: null },
              ...existing,
            ].slice(0, options.maxPlans),
          })
        }

        if (options.writeTools.includes(data.name)) {
          const rawPath = firstPath(args)
          if (rawPath === null) return tracked
          const path = absolutizePath(rawPath, state.cwd)
          return next(tracked, {
            artifacts: pushFront(
              tracked.artifacts,
              { path, turn, step, callId, seq: event.seq, operation: null },
              options.maxArtifacts,
            ),
          })
        }

        if (options.readTools.includes(data.name)) {
          const rawPath = firstPath(args)
          if (rawPath === null) return tracked
          const path = absolutizePath(rawPath, state.cwd)
          const target = 'file:' + path
          return next(tracked, {
            sources: bump(
              tracked.sources,
              (s) => s.kind === 'file' && s.target === target,
              { kind: 'file', target, turn, step, callId, count: 0 },
              options.maxSources,
            ),
          })
        }

        if (options.pageTools.includes(data.name)) {
          const url = firstUrl(args)
          if (url === null) return tracked
          // 网页只进「网页」区，不再同时写入「来源」（避免同一网址两处重复）。
          return next(tracked, {
            pages: bump(tracked.pages, (p) => p.url === url, { url, turn, step, callId, count: 0 }, options.maxPages),
          })
        }

        if (options.skillTools.includes(data.name)) {
          const skill = typeof args.name === 'string' ? args.name : typeof args.skill === 'string' ? args.skill : null
          if (skill === null) return tracked
          return next(tracked, {
            skills: bump(tracked.skills, (s) => s.name === skill, { name: skill, turn, step, callId, count: 0 }, options.maxRuntime),
          })
        }

        if (typeof data.name === 'string' && data.name.startsWith('mcp__')) {
          const parts = data.name.split('__')
          if (parts.length < 3) return tracked
          const server = parts[1]
          const tool = parts.slice(2).join('__')
          const target = server + ':' + tool
          return next(tracked, {
            mcp: bump(tracked.mcp, (m) => m.target === target, { server, tool, target, turn, step, callId, count: 0 }, options.maxRuntime),
          })
        }

        return tracked
      }

      if (event.type === 'tool/result') {
        // 写入类工具成功后，宿主在 tool/result 的 meta 里给出 create/update；
        // edit 的 meta 没有 operation，统一按 update（改动）处理。
        const message = data.message && typeof data.message === 'object' ? data.message : null
        const source = message && message.source && typeof message.source === 'object' ? message.source : null
        const callId = source && typeof source.callId === 'string' ? source.callId : null
        if (callId === null) return state

        // 计划审阅结局：tool/result 的文案即用户裁决（批准 / 跳过审阅 / 要求优化）。
        // 只记录日志里已有的事实，不推断「执行完成」或「被新版本取代」。
        if (Array.isArray(state.plans) && state.plans.some((entry) => entry.callId === callId)) {
          const outcome = planOutcomeOf(message)
          if (outcome !== null) {
            const feedback = outcome === 'rejected' ? planFeedbackOf(message) : null
            const index = state.plans.findIndex((entry) => entry.callId === callId)
            if (index >= 0 && state.plans[index].outcome !== outcome) {
              const plans = state.plans.slice()
              plans[index] = {
                ...state.plans[index],
                outcome,
                outcomeAt: typeof event.time === 'number' ? event.time : null,
                feedback: feedback ?? state.plans[index].feedback ?? null,
              }
              return next(state, { plans })
            }
          }
        }

        const meta = data.meta && typeof data.meta === 'object' ? data.meta : null
        if (meta === null) return state
        const operation =
          meta.operation === 'create' || meta.operation === 'update'
            ? meta.operation
            : typeof meta.path === 'string'
              ? 'update'
              : null
        if (operation === null) return state
        const index = state.artifacts.findIndex((item) => item.callId === callId)
        if (index < 0) return state
        const current = state.artifacts[index]
        if (current.operation === operation) return state
        const artifacts = state.artifacts.slice()
        artifacts[index] = { ...current, operation }
        return next(state, { artifacts })
      }

      if (event.type === 'deliverables/presented') {
        // present 工具成功后的交付声明：同一路径保留最新一次交付。
        const files = Array.isArray(data.files) ? data.files : []
        if (files.length === 0) return state
        const turn = typeof data.turn === 'number' ? data.turn : 0
        const callId = data.callId === undefined || data.callId === null ? null : String(data.callId)
        const origin = findCall(state, callId)
        const step = origin !== null && typeof origin.step === 'number' ? origin.step : null
        let delivered = (Array.isArray(state.delivered) ? state.delivered : []).slice()
        let changed = false
        for (const file of files) {
          const rawPath = file && typeof file.path === 'string' ? file.path : null
          if (rawPath === null) continue
          const path = absolutizePath(rawPath, state.cwd)
          if (path.length === 0) continue
          changed = true
          const description = typeof file.description === 'string' ? file.description : null
          const entry = { path, description, turn, step, callId, seq: event.seq }
          const key = normalizePath(path)
          const index = delivered.findIndex((item) => normalizePath(item.path) === key)
          if (index < 0) {
            delivered = [entry, ...delivered]
          } else {
            delivered = [{ ...delivered[index], ...entry }, ...delivered.slice(0, index), ...delivered.slice(index + 1)]
          }
        }
        if (!changed) return state
        return next(state, { delivered: delivered.slice(0, options.maxDelivered) })
      }

      if (event.type === 'todo/write') {
        // 待办整表替换：留最近一次快照，供面板在下一轮清空后回退展示「最近一轮执行」。
        const todos = Array.isArray(data.todos) ? data.todos : null
        if (todos === null) return state
        const items = []
        for (const entry of todos) {
          if (entry === null || typeof entry !== 'object') continue
          if (typeof entry.content !== 'string' || entry.content.length === 0) continue
          const status = entry.status === 'completed' || entry.status === 'in_progress' ? entry.status : 'pending'
          items.push({ content: entry.content, status })
        }
        if (items.length === 0) return state
        const at = typeof event.time === 'number' ? event.time : null
        return next(state, {
          lastTodoWriteAt: at,
          lastTodos: {
            turn: typeof state.currentTurn === 'number' ? state.currentTurn : 0,
            at,
            items: items.slice(0, options.maxTodos),
          },
        })
      }

      if (event.type === 'job/registered') {
        const call = data.toolCall && typeof data.toolCall === 'object' ? data.toolCall : null
        const jobId = String(data.jobId)
        if (state.jobs.some((j) => j.jobId === jobId)) return state
        const callIdValue = call ? String(call.callId) : null
        const rootCallIdValue = call ? String(call.rootCallId) : null
        const calls = Array.isArray(state.calls) ? state.calls : []
        const originCall =
          calls.find((entry) => entry.callId === rootCallIdValue) || calls.find((entry) => entry.callId === callIdValue)
        return next(state, {
          jobs: pushFront(
            state.jobs,
            {
              jobId,
              kind: String(data.kind),
              label: String(data.label),
              owner: String(data.owner),
              callId: callIdValue,
              rootCallId: rootCallIdValue,
              turn: originCall ? originCall.turn : null,
              step: originCall && typeof originCall.step === 'number' ? originCall.step : null,
              startedAt: typeof data.startedAt === 'number' ? data.startedAt : 0,
              finishedAt: null,
              status: 'running',
              detail: null,
            },
            options.maxJobs,
          ),
        })
      }

      if (event.type === 'job/settled') {
        const jobId = String(data.jobId)
        const index = state.jobs.findIndex((j) => j.jobId === jobId)
        if (index < 0) return state
        const status = JOB_STATUSES.has(data.status) ? data.status : 'completed'
        const jobs = state.jobs.slice()
        jobs[index] = {
          ...jobs[index],
          finishedAt: typeof data.finishedAt === 'number' ? data.finishedAt : null,
          status,
          detail: typeof data.detail === 'string' ? data.detail : null,
        }
        return next(state, { jobs })
      }

      return state
    },
    wire: {
      summary: false,
      viewSchema: passthroughSchema,
      view: (state) => withExistence(state.view),
    },
  }

  ctx.effect(() => {
    const pending = ctx.sessionProjections.register(definition)
    return () => {
      Promise.resolve(pending)
        .then((handle) => {
          if (handle && typeof handle.dispose === 'function') handle.dispose()
        })
        .catch(() => {})
    }
  }, 'process-management projection')
}

/* 文件存活标记：产出/来源行在 wire.view 下发前补 exists。
 * apply 保持纯函数（无关事件返回同一 state 引用），只读探测放在 view 侧；
 * 每个路径 3 秒 TTL 缓存，避免流式事件把 stat 放大成 O(事件数 × 行数)。 */
const EXISTS_TTL_MS = 3000
const existsCache = new Map()

function pathExists(target, now) {
  if (typeof target !== 'string' || target.length === 0 || !isAbsolute(target)) return true
  const hit = existsCache.get(target)
  if (hit !== undefined && now - hit.at < EXISTS_TTL_MS) return hit.ok
  let ok = true
  try {
    ok = existsSync(target)
  } catch {
    ok = true
  }
  if (existsCache.size >= 1000) existsCache.clear()
  existsCache.set(target, { ok, at: now })
  return ok
}

function withExistence(view) {
  if (view === null || typeof view !== 'object') return view
  const now = Date.now()
  const markFile = (row) => (row && typeof row.path === 'string' ? { ...row, exists: pathExists(row.path, now) } : row)
  const markSource = (row) => {
    if (!row || row.kind !== 'file' || typeof row.target !== 'string' || !row.target.startsWith('file:')) return row
    return { ...row, exists: pathExists(row.target.slice('file:'.length), now) }
  }
  return {
    ...view,
    artifacts: Array.isArray(view.artifacts) ? view.artifacts.map(markFile) : view.artifacts,
    delivered: Array.isArray(view.delivered) ? view.delivered.map(markFile) : view.delivered,
    sources: Array.isArray(view.sources) ? view.sources.map(markSource) : view.sources,
  }
}

function next(state, patch) {
  const merged = { ...state, ...patch }
  return {
    ...merged,
    view: {
      cwd: merged.cwd ?? null,
      artifacts: merged.artifacts,
      delivered: merged.delivered,
      sources: merged.sources,
      pages: merged.pages,
      jobs: merged.jobs,
      skills: merged.skills,
      mcp: merged.mcp,
      plans: Array.isArray(merged.plans) ? merged.plans : [],
      lastTodos: merged.lastTodos ?? null,
      activity: {
        turnActive: !!merged.turnActive,
        currentTurn: typeof merged.currentTurn === 'number' ? merged.currentTurn : 0,
        lastUserAt: typeof merged.lastUserAt === 'number' ? merged.lastUserAt : null,
        todoWriteAt: typeof merged.lastTodoWriteAt === 'number' ? merged.lastTodoWriteAt : null,
      },
    },
  }
}
