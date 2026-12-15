/**
 * dsh-process-management-ql — Client 入口（UI 精修版）。
 *
 * 形态：对话区域右侧的贴边面板（在 conversation.hero.frame 层内绝对定位，与对话区域
 * 上下界对齐），由会话头部的「过程管理」按钮打开/关闭；通过 session 子槽复用 Body
 * 拿会话投影，并用宿主的 end reserve 让转录和输入框左移，避免遮挡；点面板内
 * 文件/计划/侧栏网页时自动收起，右侧边栏打开时也自动收起。
 *
 * 本版只改表现层：分区里的每类条目都按 DSH 原生 UI 的同一套组件/尺寸/交互重做——
 *   任务目标  = 原生 GoalBar（36px 行、13/24 标签、28px 圆形图标按钮、悬停浮层提示）
 *   计划模式  = 原生 PlanCard（60px 卡、40px 圆角图标块、13/20 标题、10/16 描述、28px 按钮）
 *   产出      = 原生文件树行（FileTypeIcon + 13px 文件名 + 右侧 10px mono 元信息）
 *   来源/网页 = 原生引用行（回形针/地球图标 + 单行省略 + ×次数）
 *   Skill·MCP = 原生 SkillRow（Skill/Api 图标 + 名称 + 次数徽标）
 *   后台任务  = 原生 JobListAction 行（StateDot 状态点 + kind 徽标 + mono 标签 + 时长）
 *
 * 原生组件通过 `@deepseek-ai/dsh-client-ui-primitives` 获取（图标、Tooltip、StateDot、
 * FileTypeIcon）。该模块在模块表中不一定可用，因此所有原生组件都带最小 fallback：
 * 取不到时用自绘 SVG 图标 / 自绘状态点 / 扩展名色块，观感不塌。
 *
 * 未启用原生样式表：分区样式集中注入到本插件的 <style>，只使用 DSH 已有的
 * --dsw-* 设计变量（带字面量兜底），不改宿主全局样式，也不依赖宿主类名。
 *
 * 「条目菜单」：不再做「跳到某轮/某张卡」的定位（宿主 0.2.2-rc.5 没有该公开 API），
 * 改为每条记录一个「更多操作」菜单（行尾 ⋯ 或右键，两者是同一个菜单）：
 *   文件行 = 宿主原生文件菜单（侧边栏/浮动窗口/文件管理器/默认应用/复制路径…）
 *            + 本插件追加「复制引用」「来源：第 N 轮 · 第 S 步」；
 *   网页行 = 宿主原生 URL 菜单（侧边栏/系统浏览器/复制链接）+ 来源信息；
 *   后台任务 / Skill·MCP = 本插件自定义 target kind 的动作（复制 ID/标题/名称 + 来源信息）。
 * 菜单由宿主的 ui-context-menu 服务渲染、定位与键盘导航；本插件只注册贡献者和 target，
 * 不占用任何插槽，不会重演 2026-12-08 14:55 那次「往 conversation.session 单槽
 * 加占用者导致冷启动卡死」的事故。取不到菜单服务时行尾不显示按钮，其余功能不受影响。
 *
 * 约束：Client 不做 folding、不重复筛选；只读宿主投影；动作失败行内提示，不弹窗。
 */

window.__ModuleLoader__.load({
  id: 'dsh-process-management-ql',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PLUGIN = 'dsh-process-management-ql'
    const KEY = 'processManagement'
    const PREVIEW_LIMIT = 6
    const EXPANDED_ROWS = 10
    const STYLE_ID = 'dsh-process-management-ql-styles'
    const FRAME_SLOT = 'conversation.hero.frame'
    const PANEL_SLOT = 'dsh-process-management-ql.panel'
    /* 右侧面板自适应推开布局的边界值（与 STYLES 中的 calc 保持一致）：
       面板最窄 300、最宽 348，面板与正文之间留 40，正文至少保留 360。 */
    const PANEL_MIN_WIDTH = 300
    const PANEL_MAX_WIDTH = 480
    const PANEL_MIN_CHAT_WIDTH = 360
    const PANEL_GAP = 40
    const PANEL_EDGE_SLACK = 16
    const PANEL_WIDTH_KEY = 'dsh.process-management.panel-width.v1'

    /* ------------------------------------------------------------------ *
     * 产出标签分类（状态轴 × 类型轴，全部客户端派生，不碰宿主投影结构）
     * ------------------------------------------------------------------ */

    const STATE_ORDER = { 交付: 0, 新增: 1, 改动: 2, 临时: 3 }
    const TYPE_ORDER = ['文档', '表格', '演示', 'PDF', '图片', '视频', '音频', '网页', '代码', '脚本', '数据', '配置', '压缩包', '字体', '其他']
    const STATE_CHIP_CLASS = {
      交付: 'tm-chip-state-deliver',
      新增: 'tm-chip-state-add',
      改动: 'tm-chip-state-change',
      临时: 'tm-chip-state-temp',
    }
    /* 方案 C：类型卡跟随状态的同 hue 淡底，行内只有一种色相，状态实底最醒目 */
    const TYPE_CHIP_CLASS = {
      交付: 'tm-chip-type-deliver',
      新增: 'tm-chip-type-add',
      改动: 'tm-chip-type-change',
      临时: 'tm-chip-type-temp',
    }
    const TYPE_BY_EXT = {
      md: '文档', markdown: '文档', mdx: '文档', txt: '文档', rtf: '文档', doc: '文档', docx: '文档', docm: '文档', odt: '文档',
      pages: '文档', epub: '文档', mobi: '文档', azw3: '文档', one: '文档', tex: '文档', bib: '文档',
      xlsx: '表格', xls: '表格', xlsm: '表格', xlsb: '表格', ods: '表格', csv: '表格', tsv: '表格', numbers: '表格',
      ppt: '演示', pptx: '演示', pptm: '演示', odp: '演示', key: '演示',
      pdf: 'PDF',
      png: '图片', jpg: '图片', jpeg: '图片', jpe: '图片', gif: '图片', webp: '图片', svg: '图片', svgz: '图片', ico: '图片', bmp: '图片',
      tif: '图片', tiff: '图片', avif: '图片', heic: '图片', heif: '图片', jxl: '图片', raw: '图片', cr2: '图片', nef: '图片', arw: '图片',
      psd: '图片', ai: '图片', eps: '图片', sketch: '图片', fig: '图片', xcf: '图片',
      html: '网页', htm: '网页', mhtml: '网页', mht: '网页', xhtml: '网页',
      js: '代码', jsx: '代码', ts: '代码', tsx: '代码', mts: '代码', cts: '代码', py: '代码', rb: '代码', go: '代码', rs: '代码',
      java: '代码', c: '代码', h: '代码', cpp: '代码', cc: '代码', cxx: '代码', hpp: '代码', hh: '代码', cs: '代码', php: '代码',
      lua: '代码', kt: '代码', kts: '代码', swift: '代码', vue: '代码', svelte: '代码', sql: '代码', dart: '代码', scala: '代码',
      r: '代码', jl: '代码', m: '代码', mm: '代码', asm: '代码', s: '代码', pl: '代码', proto: '代码', graphql: '代码', gql: '代码',
      mjs: '脚本', cjs: '脚本', ps1: '脚本', psm1: '脚本', sh: '脚本', bash: '脚本', zsh: '脚本', bat: '脚本', cmd: '脚本', ps: '脚本',
      ipynb: '脚本', tcl: '脚本',
      json: '数据', jsonl: '数据', ndjson: '数据', xml: '数据', parquet: '数据', avro: '数据', arrow: '数据', feather: '数据',
      sqlite: '数据', sqlite3: '数据', db: '数据', orc: '数据', h5: '数据', hdf5: '数据', npy: '数据', npz: '数据', pickle: '数据', pkl: '数据',
      yaml: '配置', yml: '配置', ini: '配置', toml: '配置', conf: '配置', cfg: '配置', env: '配置', properties: '配置', plist: '配置',
      gitignore: '配置', gitattributes: '配置', editorconfig: '配置', dockerfile: '配置', lock: '配置', nvmrc: '配置',
      zip: '压缩包', rar: '压缩包', '7z': '压缩包', tar: '压缩包', gz: '压缩包', tgz: '压缩包', bz2: '压缩包', xz: '压缩包',
      zst: '压缩包', lz4: '压缩包', iso: '压缩包', dmg: '压缩包', whl: '压缩包', jar: '压缩包', apk: '压缩包',
      mp4: '视频', m4v: '视频', mov: '视频', webm: '视频', mkv: '视频', avi: '视频', wmv: '视频', flv: '视频', f4v: '视频',
      mpg: '视频', mpeg: '视频', mpe: '视频', '3gp': '视频', '3g2': '视频', ogv: '视频',
      m2ts: '视频', vob: '视频', rmvb: '视频', asf: '视频', mxf: '视频', gifv: '视频',
      mp3: '音频', wav: '音频', flac: '音频', m4a: '音频', aac: '音频', ogg: '音频', oga: '音频', opus: '音频', wma: '音频',
      aiff: '音频', aif: '音频', alac: '音频', ape: '音频', mid: '音频', midi: '音频', amr: '音频', ac3: '音频', dts: '音频',
      ttf: '字体', otf: '字体', ttc: '字体', woff: '字体', woff2: '字体', eot: '字体',
      log: '其他', tmp: '其他', bak: '其他',
    }
    function normalizePath(value) {
      return String(value === undefined || value === null ? '' : value)
        .replace(/\//g, '\\')
        .toLowerCase()
    }
    function isTempPath(value) {
      const path = normalizePath(value)
      return path.includes('\\.dsh-artifacts\\') || path.includes('\\temp\\') || path.includes('\\tmp\\')
    }
    function extensionOf(value) {
      const name = String(value === undefined || value === null ? '' : value).split(/[\\/]/).pop()
      const index = name.lastIndexOf('.')
      return index <= 0 ? '' : name.slice(index + 1).toLowerCase()
    }
    function fileTypeOf(value) {
      return TYPE_BY_EXT[extensionOf(value)] || '其他'
    }
    /**
     * 合并写/改事件与 present 交付事件，按「状态 → 类型 → 最新」排序。
     * 状态：交付（present 过）> 新增（本会话首次创建）> 改动（写/改已有文件）> 临时（过程目录）。
     */
    function artifactRows(items, delivered) {
      const latest = new Map()
      const created = new Set()
      for (const item of Array.isArray(items) ? items : []) {
        if (!item || typeof item.path !== 'string') continue
        const key = normalizePath(item.path)
        if (item.operation === 'create') created.add(key)
        const turn = typeof item.turn === 'number' ? item.turn : 0
        const seq = typeof item.seq === 'number' ? item.seq : 0
        const prev = latest.get(key)
        if (prev === undefined || turn > prev.turn || (turn === prev.turn && seq > prev.seq)) {
          latest.set(key, {
            path: item.path,
            turn: item.turn,
            step: item.step === undefined ? null : item.step,
            seq: item.seq,
            callId: item.callId === undefined ? null : item.callId,
            operation: item.operation === undefined ? null : item.operation,
            exists: item.exists,
          })
        }
      }
      const deliveredByPath = new Map()
      for (const item of Array.isArray(delivered) ? delivered : []) {
        if (!item || typeof item.path !== 'string') continue
        const key = normalizePath(item.path)
        if (!deliveredByPath.has(key)) deliveredByPath.set(key, item)
        if (!latest.has(key)) {
          latest.set(key, {
            path: item.path,
            turn: item.turn,
            step: item.step === undefined ? null : item.step,
            seq: item.seq,
            callId: item.callId === undefined ? null : item.callId,
            operation: null,
            exists: item.exists,
          })
        }
      }
      const rows = []
      for (const entry of latest.values()) {
        const delivery = deliveredByPath.get(normalizePath(entry.path))
        const state =
          delivery !== undefined
            ? '交付'
            : isTempPath(entry.path)
              ? '临时'
              : created.has(normalizePath(entry.path))
                ? '新增'
                : '改动'
        const gone = entry.exists === false || (delivery !== undefined && delivery.exists === false)
        rows.push({ ...entry, exists: gone ? false : undefined, state, type: fileTypeOf(entry.path) })
      }
      rows.sort((a, b) => {
        const byState = STATE_ORDER[a.state] - STATE_ORDER[b.state]
        if (byState !== 0) return byState
        const byType = TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)
        if (byType !== 0) return byType
        const turnA = typeof a.turn === 'number' ? a.turn : 0
        const turnB = typeof b.turn === 'number' ? b.turn : 0
        if (turnA !== turnB) return turnB - turnA
        return (b.seq || 0) - (a.seq || 0)
      })
      return rows
    }

    /* ------------------------------------------------------------------ *
     * 原生 primitives（图标 / Tooltip / StateDot / FileTypeIcon）
     * ------------------------------------------------------------------ */

    let primitives = null
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives') || null
    } catch {
      primitives = null
    }
    const prim = primitives || {}

    /** 原生组件取不到时的最小自绘图标（16×16 viewBox，currentColor）。 */
    const GLYPHS = {
      goal: '<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/>',
      plan: '<path d="M3.5 4.5h9M3.5 8h9M3.5 11.5h5.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
      jobs: '<rect x="3" y="4.6" width="4.4" height="6.8" rx="1" fill="currentColor"/><path d="M10 5.6l3 2.4-3 2.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
      screen: '<rect x="2.4" y="3.1" width="11.2" height="7.4" rx="1.7" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="4.9" cy="5.5" r=".95" fill="currentColor"/><path d="M6.8 5.5h4.4" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/><circle cx="4.9" cy="7.9" r=".95" fill="currentColor"/><path d="M6.8 7.9h3.1" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/><path d="M8 10.5v2M5.8 12.5h4.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      skill: '<path d="M8 2.7l1.6 3.3 3.5.5-2.6 2.5.6 3.5L8 10.8l-3.1 1.7.6-3.5-2.6-2.5 3.5-.5z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>',
      mcp: '<path d="M8 2.6l4.6 2.7v5.4L8 13.4 3.4 10.7V5.3z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
      globe: '<circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2.6 8h10.8M8 2.6c1.8 1.6 2.7 3.4 2.7 5.4S9.8 12 8 13.4C6.2 12 5.3 10 5.3 8S6.2 4.2 8 2.6z" fill="none" stroke="currentColor" stroke-width="1.1"/>',
      link: '<path d="M6.3 9.7l3.4-3.4M6 5.3l1-1a2.4 2.4 0 013.4 3.4l-1 1M10 10.7l-1 1a2.4 2.4 0 01-3.4-3.4l1-1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      clip: '<path d="M10.6 4.4L6 9a1.9 1.9 0 002.6 2.6l4.4-4.4a3.3 3.3 0 00-4.6-4.6L3.8 7.2a4.7 4.7 0 001.4 7.3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      pause: '<rect x="5" y="4" width="2" height="8" rx="0.6" fill="currentColor"/><rect x="9" y="4" width="2" height="8" rx="0.6" fill="currentColor"/>',
      play: '<path d="M5.6 3.9l6 4.1-6 4.1z" fill="currentColor"/>',
      trash: '<path d="M3.6 5h8.8M6.6 5V3.9h2.8V5M5 5l.6 8h4.8L11 5M7 7.4v3.4M9 7.4v3.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
      more: '<circle cx="3.4" cy="8" r="1.15" fill="currentColor"/><circle cx="8" cy="8" r="1.15" fill="currentColor"/><circle cx="12.6" cy="8" r="1.15" fill="currentColor"/>',
      copy: '<rect x="5.6" y="5.6" width="7" height="7" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.6 5.6V4.2a1.4 1.4 0 00-1.4-1.4H4.2a1.4 1.4 0 00-1.4 1.4v5a1.4 1.4 0 001.4 1.4h1.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      dot: '<circle cx="8" cy="8" r="3" fill="currentColor"/>',
      restart: '<path d="M12.7 6.2A5 5 0 1 0 13.1 8.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M13 3.4v3.2H9.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
      probe: '<path d="M2.6 8h2.1l1.4-3.4 2 6.8 1.3-3.4h4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
      chevronUp: '<path d="M4.5 9.6L8 6.1l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
      chevronDown: '<path d="M4.5 6.4L8 9.9l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
      close: '<path d="M4.6 4.6l6.8 6.8M11.4 4.6l-6.8 6.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
      edit: '<path d="M11.2 2.9l1.9 1.9-7.6 7.6-2.4.6.6-2.4z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.9 4.2l1.9 1.9" fill="none" stroke="currentColor" stroke-width="1.25"/>',
      check: '<circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.4 8.2l1.8 1.8 3.4-3.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
      panel: '<rect x="2.6" y="3.4" width="10.8" height="9.2" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.6 3.4v9.2M11.4 8h2.2M12.6 7l1 1-1 1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>',
      todo: '<rect x="3.2" y="3.2" width="9.6" height="10" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.2 3.2V2.1h3.6v1.1" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/><path d="M5.8 8.2l1.4 1.4 2.9-3" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
    }

    /**
     * 需要 24 网格才画得清的图标（齿轮等）。16 网格上齿轮锯齿会糊成一圈放射线，
     * 视觉上像太阳，所以这类图标单独存放、单独给 viewBox。
     */
    const GLYPHS24 = {
      settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    }

    /** primitives 的组件可能是函数、forwardRef 或 memo 对象，统一按可渲染值判断。 */
    function isRenderable(value) {
      return (
        typeof value === 'function' ||
        (value !== null && typeof value === 'object' && typeof value.$$typeof !== 'undefined')
      )
    }

    function Icon({ name, size = 14, className }) {
      const Native = prim[name]
      if (isRenderable(Native)) {
        try {
          return h(Native, { size, className })
        } catch {
          /* 落到自绘 */
        }
      }
      const glyph24 = GLYPHS24[name]
      const glyph = glyph24 || GLYPHS[name] || GLYPHS.dot
      const box = glyph24 ? 24 : 16
      return h('span', {
        className: className ? 'tm-glyph ' + className : 'tm-glyph',
        style: { width: size, height: size },
        'aria-hidden': true,
        dangerouslySetInnerHTML: {
          __html: `<svg width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="none">${glyph}</svg>`,
        },
      })
    }

    /** 原生 Tooltip（`label` + 门户浮层）；取不到时退化为 title 属性。 */
    function Tip({ label, children }) {
      if (!label) return children
      const Native = prim.Tooltip
      if (isRenderable(Native)) {
        try {
          return h(Native, { portal: true, label, side: 'bottom', delayMs: 400 }, children)
        } catch {
          /* 落到 title */
        }
      }
      if (React.isValidElement(children)) {
        return React.cloneElement(children, { title: children.props.title || label })
      }
      return children
    }

    /**
     * 后台任务状态图标（方案 B：全描边）。
     * 运行中/停止中 = 旋转弧；已完成 = 细圈 + 勾；失败 = 细圈 + 叉；已停止 = 细圈 + 横杠。
     */
    const STATUS_SPIN_CLASS = { running: 'tm-status-spin-fast', stopping: 'tm-status-spin-slow' }
    const STATUS_ICON_CLASS = {
      running: 'tm-status-running',
      stopping: 'tm-status-stopping',
      completed: 'tm-status-completed',
      failed: 'tm-status-failed',
      killed: 'tm-status-killed',
    }

    function StatusIcon({ status, className }) {
      const key = typeof status === 'string' ? status : 'unknown'
      const spinning = key === 'running' || key === 'stopping'
      const classes = ['tm-statusicon', STATUS_ICON_CLASS[key] || 'tm-status-unknown']
      if (spinning) classes.push(STATUS_SPIN_CLASS[key])
      if (className) classes.push(className)
      const children = []
      if (spinning) {
        children.push(
          h('circle', {
            className: 'tm-status-arc',
            cx: 8,
            cy: 8,
            r: 6.2,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.8,
            strokeDasharray: '29.2 9.7',
            strokeLinecap: 'round',
          }),
        )
      } else {
        children.push(h('circle', { cx: 8, cy: 8, r: 6.2, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 }))
        if (key === 'completed') {
          children.push(
            h('path', {
              d: 'M4.9 8.35L7.05 10.5L11.1 5.9',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.7,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            }),
          )
        } else if (key === 'failed') {
          children.push(
            h('path', {
              d: 'M6.1 6.1L9.9 9.9M9.9 6.1L6.1 9.9',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.7,
              strokeLinecap: 'round',
            }),
          )
        } else if (key === 'killed') {
          children.push(
            h('path', {
              d: 'M5.8 8H10.2',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.7,
              strokeLinecap: 'round',
            }),
          )
        } else {
          children.push(h('circle', { cx: 8, cy: 8, r: 2.6, fill: 'currentColor' }))
        }
      }
      return h(
        'svg',
        { className: classes.join(' '), viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false' },
        ...children,
      )
    }

    /** 原生文件类型图标；取不到时用扩展名色块。 */
    function FileGlyph({ path, size = 16 }) {
      const Native = prim.FileTypeIcon
      if (isRenderable(Native)) {
        try {
          return h(Native, { path, size })
        } catch {
          /* 落到扩展名块 */
        }
      }
      const ext = extensionOf(path)
      return h(
        'span',
        { className: 'tm-filebadge', style: { width: size, height: size } },
        ext ? ext.slice(0, 2).toUpperCase() : '·',
      )
    }

    /* ------------------------------------------------------------------ *
     * 样式（只读 --dsw-* 变量，全部带字面量兜底）
     * ------------------------------------------------------------------ */

    const STYLES = `
/* 右侧过程管理面板：打开时贴边停靠、与上下边界对齐，并始终让宿主预留 end reserve。
   面板宽度在 300–348px 间自适应，正文宽度至少保留 360px；宿主默认正文最小 680px，
   这里仅在面板实际停靠显示时，把正文列宽收紧到面板左侧的可用空间，关闭面板即恢复用户宽度。 */
[data-conversation-content]:not([data-conversation-variant='embedded']):has(.tm-root[data-tm-mode='docked']:not([hidden])) {
  --tm-dock-width: clamp(
    300px,
    calc(var(--dsh-conversation-viewport-width, 1100px) - 360px - var(--dsh-composer-side-clearance, 16px) - 16px - 40px),
    348px
  );
  --tm-dock-reserve: calc(var(--tm-dock-width) + 40px);
  --dsh-chat-end-reserve: var(--tm-dock-reserve);
  --dsh-chat-content-width-resolved: min(
    var(--dsh-chat-user-width, clamp(680px, calc(var(--dsh-conversation-column-width) * 0.64), 880px)),
    max(
      360px,
      calc(var(--dsh-conversation-viewport-width, 1100px) - var(--tm-dock-reserve) - var(--dsh-composer-side-clearance, 16px) - 16px)
    )
  );
}
[data-conversation-content][data-conversation-variant='embedded'] .tm-root {
  display: none !important;
}
.tm-root {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 348px;
  max-width: 100%;
  color: var(--dsw-alias-label-primary, #e6edf3);
  background: var(--dsw-alias-bg-layer-1, #151b23);
  border: 0;
  border-left: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 140, 160, 0.25));
  border-radius: 0;
  box-shadow: none;
  font-size: 13px;
  line-height: 1.5;
}
.tm-root[data-tm-mode='docked'] {
  width: var(--tm-dock-width, 348px);
}
/* 停靠时左缘拖拽手柄：手动宽度会覆盖 --tm-dock-width，双击恢复自适应。 */
.tm-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 7;
  width: 8px;
  cursor: col-resize;
  touch-action: none;
  background: transparent;
}
.tm-resizer::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 2px;
  background: transparent;
  transition: background 120ms ease;
}
.tm-resizer:hover::after,
.tm-resizer:focus-visible::after {
  background: var(--dsw-alias-state-business-primary, #409eff);
}
.tm-resizer:focus-visible { outline: none; }
/* 极窄降级：窗口无法同时容纳 360px 正文和 300px 面板时改为浮层，只覆盖转录区右侧并在输入框上方收住。 */
.tm-root[data-tm-mode='overlay'] {
  top: 12px;
  right: 8px;
  bottom: calc(var(--dsh-composer-height, 152px) + 12px);
  z-index: 8;
  width: min(320px, calc(100% - 16px));
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 140, 160, 0.25));
  border-radius: var(--dsw-radius-lg, 12px);
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.24));
  overflow: hidden;
}
.tm-root[hidden] { display: none; }

/* 顶部常驻栏（28px）：左标题 + 右齿轮；设置浮层从栏底展开，不遮挡内容 */
.tm-topbar {
  position: relative;
  z-index: 6;
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  box-sizing: border-box;
  padding: 0 6px 0 10px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1, rgba(127, 140, 160, 0.18));
}
.tm-topbar-title {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary, #9fb0c0);
}
.tm-topbar-actions {
  position: relative;
  margin-left: auto;
  display: flex;
  align-items: center;
}
.tm-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 6px 12px;
  border-radius: 0;
}

.tm-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 4px 10px 3px;
  border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(127, 140, 160, 0.18));
}
.tm-head-first { margin-top: 2px; padding-top: 4px; border-top: 0; }
.tm-headlabel {
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}
.tm-headhint {
  margin-left: auto;
  font-size: 10px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.tm-list { display: flex; flex-direction: column; flex: none; gap: 1px; margin: 0; padding: 1px 2px; }
.tm-list-scroll {
  max-height: 270px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-scrollbar-thumb, rgba(110, 118, 129, 0.45)) transparent;
}
.tm-list-scroll::-webkit-scrollbar { width: 8px; }
.tm-list-scroll::-webkit-scrollbar-track { background: transparent; }
.tm-list-scroll::-webkit-scrollbar-thumb {
  border-radius: 4px;
  background: var(--dsw-alias-scrollbar-thumb, rgba(110, 118, 129, 0.45));
}
.tm-empty { padding: 2px 10px 6px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8b949e); }
.tm-error { padding: 2px 10px 6px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary, #e5534b); }
.tm-notice {
  margin: 4px 10px 2px;
  padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 140, 160, 0.28));
  border-radius: var(--dsw-radius-md, 8px);
  color: var(--dsw-alias-state-warn-primary, #d29922);
  font-size: 11px;
  line-height: 16px;
}
.tm-more {
  display: block;
  box-sizing: border-box;
  width: 100%;
  margin: 0;
  padding: 2px 10px 6px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  text-align: left;
  cursor: pointer;
}
.tm-more:hover { color: var(--dsw-alias-label-secondary, #b6c2cf); }
.tm-more:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: -2px; }
.tm-glyph, .tm-fileicon { flex: none; display: inline-flex; align-items: center; justify-content: center; }
.tm-fileicon { color: var(--dsw-alias-label-secondary, #b6c2cf); }
.tm-statusicon {
  flex: none;
  display: inline-block;
  width: 16px;
  height: 16px;
  color: var(--dsw-alias-label-secondary, #b6c2cf);
}
.tm-statusicon.tm-status-running { color: var(--dsw-alias-state-business-primary, #4f8ef7); }
.tm-statusicon.tm-status-stopping { color: var(--dsw-alias-state-warn-primary, #d29922); }
.tm-statusicon.tm-status-completed { color: var(--dsw-alias-state-success-primary, #33a06f); }
.tm-statusicon.tm-status-failed { color: var(--dsw-alias-state-error-primary, #e5534b); }
.tm-statusicon.tm-status-killed { color: var(--dsw-alias-label-tertiary, #8b949e); }
.tm-statusicon.tm-status-unknown { color: var(--dsw-alias-label-tertiary, #8b949e); }
.tm-statusicon .tm-status-arc { transform-origin: 8px 8px; }
.tm-statusicon.tm-status-spin-fast .tm-status-arc { animation: tm-status-spin 1s linear infinite; }
.tm-statusicon.tm-status-spin-slow .tm-status-arc { animation: tm-status-spin 1.6s linear infinite; }
@keyframes tm-status-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .tm-statusicon.tm-status-spin-fast .tm-status-arc,
  .tm-statusicon.tm-status-spin-slow .tm-status-arc { animation: none; }
}
.tm-filebadge {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 140, 160, 0.28));
  background: var(--dsw-alias-card-fill, rgba(127, 140, 160, 0.10));
  color: var(--dsw-alias-label-tertiary, #8b949e);
  font-size: 9px;
  line-height: 1;
  font-weight: 600;
}

/* 通用行：文件树/引用行 */
.tm-row {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 24px;
  margin: 0;
  padding: 3px 10px;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}
button.tm-row { cursor: pointer; }
button.tm-row:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.14)); }
button.tm-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: -2px; }
/* 已删除/不存在的文件：留位置、划掉名字、降透明度，一眼可辨且不丢上下文 */
.tm-row-missing .tm-name { text-decoration: line-through; color: var(--dsw-alias-label-secondary, #b6c2cf); }
.tm-row-missing .tm-fileicon,
.tm-row-missing .tm-dir { opacity: 0.6; }
.tm-row-missing .tm-chip:not(.tm-chip-state-missing) { opacity: 0.6; }
.tm-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary, #e6edf3);
}
.tm-name-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #b6c2cf); }
.tm-meta {
  flex: none;
  min-width: 24px;
  text-align: right;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  font-variant-numeric: tabular-nums;
}

/* Skill·MCP 行：图标配色 + 可点击态（单击打开/复制，右键/⋯ 出菜单） */
.tm-glyph-skill { color: #a371f7; }
.tm-row-click { cursor: pointer; }
.tm-row-click:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.14)); }

/* 产出分类标签：状态卡 + 类型卡，统一贴住定位按钮左侧（文件名省略号让位） */
.tm-name-shrink { flex: 0 1 auto; }
/* 来源行：文件名后的灰色父目录缩写（过长时截断） */
.tm-dir {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 10px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}
.tm-chips { flex: none; display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
.tm-chip {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  height: 16px;
  padding: 0 5px;
  border-radius: var(--dsw-radius-xs, 4px);
  font-size: 10px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
}
.tm-chip-state-deliver { background: var(--dsw-alias-state-business-primary, #4f8ef7); color: #ffffff; }
.tm-chip-state-add { background: var(--dsw-alias-state-success-primary, #33a06f); color: #ffffff; }
.tm-chip-state-change { background: var(--dsw-alias-state-warning-primary, #d29922); color: #241a04; }
.tm-chip-state-temp { background: var(--dsw-alias-fill-l3, rgba(127, 140, 160, 0.24)); color: var(--dsw-alias-label-primary, #e6edf3); }
.tm-chip-state-missing { background: var(--dsw-alias-fill-l3, rgba(127, 140, 160, 0.24)); color: var(--dsw-alias-label-secondary, #b6c2cf); }
.tm-chip-type-deliver { background: var(--dsw-alias-state-business-tertiary, rgba(79, 142, 247, 0.16)); color: var(--dsw-alias-state-business-primary, #4f8ef7); }
.tm-chip-type-add { background: var(--dsw-alias-state-success-tertiary, rgba(51, 160, 111, 0.16)); color: var(--dsw-alias-state-success-primary, #33a06f); }
.tm-chip-type-change { background: var(--dsw-alias-state-warning-tertiary, rgba(210, 153, 34, 0.18)); color: var(--dsw-alias-state-warning-primary, #d29922); }
.tm-chip-type-temp { background: var(--dsw-alias-fill-l2, rgba(127, 140, 160, 0.14)); color: var(--dsw-alias-label-secondary, #b6c2cf); }

/* 目标进度：目标文本与相位由原生 GoalBar 承担，这里只剩进度行与受阻事实 */
.tm-goalerror { margin: 2px 12px 0; font-size: 11px; line-height: 16px; color: var(--dsw-alias-state-error-primary, #e5534b); }

/* 计划：原生 PlanCard 60px 卡 */
.tm-card {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 60px;
  margin: 2px 10px 0;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(127, 140, 160, 0.18));
  border-radius: var(--dsw-radius-lg, 12px);
  background: var(--dsw-alias-card-fill, rgba(127, 140, 160, 0.08));
}
.tm-cardtile {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(127, 140, 160, 0.18));
  border-radius: 10px;
  background: var(--dsw-alias-card-tile-fill, rgba(127, 140, 160, 0.12));
  color: var(--dsw-alias-label-secondary, #b6c2cf);
}
.tm-cardbody { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; justify-content: center; }
/* 计划标题是历史交付物：11px / 400 / 单行省略，与「全部计划」列表行同规格，长句不再压过正文 */
.tm-cardtitle {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 16px;
  font-weight: 400;
  color: var(--dsw-alias-label-primary, #e6edf3);
}
.tm-carddesc {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}
.tm-planbtn {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3, rgba(127, 140, 160, 0.36));
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-primary, #e6edf3);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.tm-planbtn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.14)); }
.tm-planbtn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: 1px; }

/* 后台任务：原生 JobListAction 行 */
.tm-jobrow {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  padding: 3px 10px;
  border-radius: var(--dsw-radius-md, 8px);
}
.tm-jobrow-live { background: var(--dsw-alias-fill-l2, rgba(127, 140, 160, 0.09)); }
.tm-kind {
  flex: none;
  padding: 0 5px;
  border-radius: var(--dsw-radius-xs, 4px);
  background: var(--dsw-alias-fill-l2, rgba(127, 140, 160, 0.14));
  color: var(--dsw-alias-label-secondary, #b6c2cf);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 16px;
}
.tm-joblabel {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary, #e6edf3);
}
.tm-jobstatus {
  flex: none;
  max-width: 42%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}
.tm-jobduration {
  flex: none;
  min-width: 36px;
  text-align: right;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  font-variant-numeric: tabular-nums;
}

/* 后台任务（方案甲）：运行中双行 + 已结束单行 + 详情卡 */
.tm-jobrow { cursor: pointer; }
.tm-jobrow:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: -2px; }
.tm-jobrow-open { background: var(--dsw-alias-interactive-bg-active, rgba(127, 140, 160, 0.16)); }
.tm-jobbody {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.tm-joblabel-main { flex: 1 1 auto; }
.tm-jobmeta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.tm-jobstate {
  flex: none;
  font-size: 10px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}
.tm-jobdetail {
  margin: 2px 10px 6px 32px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(127, 140, 160, 0.2));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-fill-l2, rgba(127, 140, 160, 0.06));
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tm-jobcmd {
  margin: 0;
  max-height: 120px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 15px;
  color: var(--dsw-alias-label-secondary, #b6c2cf);
}
.tm-jobdetailmeta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  font-size: 10px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}
.tm-jobdetailbtns { display: flex; gap: 6px; }
.tm-detailbtn {
  padding: 2px 8px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 140, 160, 0.28));
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-secondary, #b6c2cf);
  font: inherit;
  font-size: 10px;
  line-height: 16px;
  cursor: pointer;
}
.tm-detailbtn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.14)); color: var(--dsw-alias-label-primary, #e6edf3); }
.tm-detailbtn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: 1px; }

/* 行尾「更多操作」按钮（文件树行 / 任务行 / 运行时行共用） */
.tm-row-split { padding: 0 2px 0 0; gap: 2px; }
.tm-rowmain {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 24px;
  padding: 3px 4px 3px 10px;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px) 0 0 var(--dsw-radius-md, 8px);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.tm-rowmain:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: -2px; }
.tm-row-split:hover, .tm-jobrow:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.14)); }
.tm-dotsbtn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 22px;
  margin: 0 2px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-secondary, #a5b1bd);
  cursor: pointer;
  opacity: 1;
}
.tm-dotsbtn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.18));
  color: var(--dsw-alias-label-primary, #e6edf3);
}
.tm-dotsbtn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: 1px; }
.tm-toast {
  position: fixed;
  left: 50%;
  bottom: 36px;
  transform: translateX(-50%);
  z-index: 2147483000;
  max-width: min(420px, 80vw);
  padding: 6px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 140, 160, 0.28));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-menu, #1c232c);
  color: var(--dsw-alias-label-primary, #e6edf3);
  font-size: 12px;
  line-height: 18px;
  box-shadow: var(--dsw-elevation-panel, 0 6px 24px rgba(0, 0, 0, 0.35));
}

/* 会话头部「过程管理」按钮：纯图标，蓝色与「对话」页签选中色一致 */
.tm-launcher {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-state-business-primary, #4f8ef7);
  cursor: pointer;
}
.tm-launcher:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.14)); }
.tm-launcher:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: 1px; }
.tm-launcher-open { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.14)); }

/* 面板设置：顶栏右侧齿轮 + 设置浮层（锚在齿轮下方，向栏外展开） */
.tm-gearbtn,
.tm-closebtn {
  flex: none;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-secondary, #9fb0c0);
  cursor: pointer;
}
.tm-gearbtn:hover,
.tm-closebtn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.16)); color: var(--dsw-alias-label-primary, #e6edf3); }
.tm-gearbtn:focus-visible,
.tm-closebtn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4f8ef7); outline-offset: 1px; }
.tm-gearbtn[aria-expanded="true"] { color: var(--dsw-alias-state-business-primary, #4f8ef7); background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.16)); }
.tm-settingspanel {
  position: absolute;
  z-index: 7;
  top: calc(100% + 4px);
  right: 0;
  width: 288px;
  max-height: min(62vh, 520px);
  overflow-y: auto;
  box-sizing: border-box;
  padding: 10px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.1));
  border-radius: 10px;
  background: var(--dsw-specific-menu, #1c2128);
  backdrop-filter: var(--dsw-menu-backdrop-filter, blur(12px));
  box-shadow: var(--dsw-elevation-panel, 0 8px 28px rgba(0, 0, 0, 0.4));
  text-align: left;
}
.tm-sethead { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 2px 6px; }
.tm-settitle { font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-primary, #e6edf3); }
.tm-setgroup { padding: 6px 0; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.07)); }
.tm-setgroup:first-of-type { border-top: 0; }
.tm-setsub { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); padding: 0 2px 4px; }
.tm-setrow { display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 2px; }
.tm-setlabel { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.tm-setname { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary, #e6edf3); }
.tm-sethint { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary, #8b98a8); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tm-arrowbox { display: inline-flex; flex: none; gap: 2px; }
.tm-arrow {
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #9fb0c0);
  cursor: pointer;
}
.tm-arrow:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.16)); color: var(--dsw-alias-label-primary, #e6edf3); }
.tm-arrow:disabled { opacity: 0.35; cursor: default; }
.tm-switch {
  box-sizing: border-box;
  position: relative;
  flex: none;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  background: var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.18));
  cursor: pointer;
  transition: background 120ms ease;
}
.tm-switch:hover { background: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.26)); }
.tm-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary, #4f8ef7); }
.tm-switch[aria-checked="true"]:hover { background: var(--dsw-alias-brand-primary, #4f8ef7); }
.tm-switch:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4f8ef7)); outline-offset: 2px; }
.tm-switch:disabled { opacity: 0.5; cursor: default; }
.tm-switch-thumb { display: block; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-switch-thumb, var(--dsw-alias-label-primary-foreground, #ffffff)); transition: transform 120ms ease; }
.tm-switch[aria-checked="true"] .tm-switch-thumb { transform: translate(16px); background: var(--dsw-alias-label-primary-foreground, #ffffff); }
.tm-setfooter { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 2px 0; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.07)); }
.tm-setreset { border: 0; background: transparent; color: var(--dsw-alias-state-business-primary, #4f8ef7); font: inherit; font-size: 11px; line-height: 16px; cursor: pointer; padding: 2px 0; }
.tm-setreset:hover { text-decoration: underline; }
.tm-settip { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-nosections { padding: 18px 12px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #9fb0c0); text-align: center; }
.tm-goalprog { display: flex; align-items: center; gap: 8px; padding: 2px 2px 0; font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-goalrounds { display: inline-flex; align-items: center; gap: 5px; flex: none; font-variant-numeric: tabular-nums; }
.tm-goaldot { width: 4px; height: 4px; border-radius: 50%; background: var(--dsw-alias-state-business-primary, #4f8ef7); }
.tm-goaldot-quiet { background: var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-goalago { margin-left: auto; flex: none; }
.tm-progcard { margin: 2px 0; padding: 8px 10px; border: 0.5px solid var(--dsw-alias-border-l1, rgba(127, 140, 160, 0.16)); border-radius: var(--dsw-radius-lg, 10px); background: var(--dsw-alias-bg-card-fill, rgba(127, 140, 160, 0.06)); }
.tm-proghead { display: flex; align-items: center; gap: 6px; min-height: 18px; }
.tm-proghead-icon { display: inline-flex; flex: none; color: var(--dsw-alias-label-secondary, #9fb0c0); }
.tm-progtitle { font-size: 12px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary, #e6edf3); }
.tm-progcounts { margin-left: auto; flex: none; font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); font-variant-numeric: tabular-nums; }
.tm-segbar { display: flex; height: 3px; margin: 8px 0 6px; border-radius: 2px; overflow: hidden; background: var(--dsw-alias-fill-l2, rgba(255, 255, 255, 0.08)); }
.tm-seg { height: 100%; }
.tm-seg-done { background: var(--dsw-alias-state-success-primary, #33a06f); }
.tm-seg-ongoing { background: var(--dsw-alias-state-business-primary, #4f8ef7); }
.tm-todolist { display: flex; flex-direction: column; gap: 4px; }
.tm-todoitem { display: flex; align-items: center; gap: 6px; min-height: 18px; font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-secondary, #9fb0c0); }
.tm-tododot { flex: none; width: 8px; height: 8px; border-radius: 50%; box-sizing: border-box; }
.tm-tododot-completed { background: var(--dsw-alias-state-success-primary, #33a06f); }
.tm-tododot-ongoing { background: var(--dsw-alias-state-business-primary, #4f8ef7); }
.tm-tododot-pending { border: 1px solid var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-tododot-unclear { background: transparent; box-shadow: inset 0 0 0 1px var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-prognote { margin: 3px 0 0 19px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tm-progcard-stale .tm-todotext { color: var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-todotext { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tm-tododone .tm-todotext { color: var(--dsw-alias-label-tertiary, #8b98a8); text-decoration: line-through; }
.tm-progmore { align-self: flex-start; margin-top: 2px; padding: 0; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary, #8b98a8); font: inherit; font-size: 10px; line-height: 16px; cursor: pointer; }
.tm-progmore:hover { color: var(--dsw-alias-state-business-primary, #4f8ef7); }
.tm-planchips { display: flex; align-items: center; gap: 8px; margin: 2px 0 4px; }
.tm-planchip { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: var(--dsw-alias-state-business-tertiary, rgba(79, 142, 247, 0.16)); color: var(--dsw-alias-state-business-primary, #4f8ef7); font: inherit; font-size: 12px; line-height: 20px; font-weight: 500; cursor: pointer; }
.tm-planchip:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(79, 142, 247, 0.24)); }
.tm-planchip-x { display: inline-flex; width: 0; overflow: hidden; opacity: 0; transition: opacity 120ms ease; }
.tm-planchip:hover .tm-planchip-x { width: auto; opacity: 1; }
.tm-planchipnote { font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-plancard-open { flex: none; height: 26px; padding: 0 10px; border: 0.5px solid var(--dsw-alias-border-l3, rgba(127, 140, 160, 0.32)); border-radius: var(--dsw-radius-sm, 6px); background: var(--dsw-alias-button-floating-fill, rgba(127, 140, 160, 0.12)); color: var(--dsw-alias-label-primary, #e6edf3); font: inherit; font-size: 11px; cursor: pointer; }
.tm-plancard-open:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.18)); }
/* 与「另有 N 个文件」同一长触发区规格：整行可点、左对齐、次要色 */
.tm-planmore { margin: 2px 0 0; padding: 2px 10px 6px; }
.tm-planlist { margin-top: 2px; }
.tm-planrow { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; min-height: 26px; padding: 1px 4px; border-radius: var(--dsw-radius-sm, 6px); }
.tm-planrow:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 140, 160, 0.12)); }
.tm-planrow-main { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 8px; border: 0; background: transparent; padding: 0; font: inherit; text-align: left; color: inherit; cursor: pointer; }
.tm-planrow-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary, #b6c2cf); }
.tm-planrow-turn { flex: none; font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-planrow-meta { flex: none; display: inline-flex; align-items: center; gap: 8px; font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); }
.tm-planrow-time { font-variant-numeric: tabular-nums; }
.tm-planrow-status { flex: none; padding: 0 6px; border-radius: 999px; font-size: 10px; line-height: 16px; }
.tm-planrow-todo { color: var(--dsw-alias-state-business-primary, #4f8ef7); background: var(--dsw-alias-state-business-tertiary, rgba(79, 142, 247, 0.16)); }
.tm-planrow-done { color: var(--dsw-alias-state-success-primary, #3fb950); background: var(--dsw-alias-state-success-tertiary, rgba(63, 185, 80, 0.16)); }
.tm-planrow-off { color: var(--dsw-alias-label-tertiary, #8b98a8); background: var(--dsw-alias-fill-l2, rgba(127, 140, 160, 0.14)); }
.tm-planrow-note { flex: 0 0 100%; padding: 0 0 2px 2px; font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b98a8); }
`

    function ensureStyles() {
      if (typeof document === 'undefined' || !document.head) return
      if (document.getElementById(STYLE_ID)) return
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = STYLES
      document.head.appendChild(style)
    }

    /* ------------------------------------------------------------------ *
     * 小工具
     * ------------------------------------------------------------------ */

    /** 最新一次 apply 中解析到的 remote 命名空间；动作触发时再按需读取。 */
    let resolveRemote = () => null

    /**
     * 宿主把每个 remote 命名空间安装成独立 Cordis 服务 `remote.<name>`（api-gateway
     * `remoteServiceKey`）：插件只有按服务名 inject 之后，`ctx.remote.<name>` 才可读。
     * 这里在 apply 里用非阻塞 inject 捕获服务，拿不到时保持 null（调用方走降级路径）。
     */
    let resolveSkills = () => null
    let resolveMcpManager = () => null
    /** 目标 / 命令命名空间：渲染期会被读取，必须先 inject 捕获，避免 Cordis 在未 inject 时抛错。 */
    let resolveCommands = () => null

    /** 安全读取 remote 命名空间：未 inject 的属性访问会抛错，统一降级为 null。 */
    function safeRemoteNamespace(target, name) {
      if (target === null || target === undefined) return null
      try {
        const value = target[name]
        return value === undefined || value === null ? null : value
      } catch {
        return null
      }
    }

    /** 右栏服务：与 remote 命名空间同理，按服务名 inject 后读取；兜底走 ctx.get。 */
    let resolveSidebar = () => null

    function sidebarService(ctx) {
      const captured = resolveSidebar()
      if (captured) return captured
      try {
        return ctx.get('sidebarRight') ?? null
      } catch {
        return null
      }
    }

    function namespaceFromScope(scope, name) {
      try {
        if (scope.remote && scope.remote[name] !== undefined) return scope.remote[name]
      } catch {
        /* ignore */
      }
      try {
        const direct = scope.get('remote.' + name)
        if (direct !== undefined) return direct
      } catch {
        /* ignore */
      }
      return null
    }

    /** 由 apply 注入：{ openFile(sessionId, path), openLink(url) }。组件只拿函数，不碰 ctx。 */
    let resolveActions = () => ({ openFile: () => {}, openLink: () => {}, openPlan: () => {} })

    /** 降级：拿不到宿主能力时把值复制到剪贴板并提示，避免点击后毫无反应（桌面/网页一致）。 */
    function fallbackCopy(text, okText) {
      const value = String(text)
      Promise.resolve()
        .then(() => writeClipboard(value))
        .then(() => notify(okText, true))
        .catch(() => notify('无法打开，也无法复制：' + value, false))
    }

    /** 与原生 chat 同一套规则：按 `ui-chat.linkOpening` 决定应用内侧栏还是系统浏览器。 */
    function openUrl(ctx, url) {
      let mode = 'new-tab'
      try {
        mode = ctx.get('configForms')?.get('ui-chat')?.getSnapshot()?.value?.linkOpening ?? 'new-tab'
      } catch {
        mode = 'new-tab'
      }
      let browserType
      try {
        browserType = ctx.get('sidebarRightTabs')?.get?.('browser')
      } catch {
        browserType = undefined
      }
      if (mode === 'sidebar' && browserType !== undefined) {
        try {
          sidebarService(ctx).openTab('browser', { params: { url } })
          return true
        } catch {
          /* 落到系统浏览器 */
        }
      }
      const value = String(url)
      const opener = typeof window !== 'undefined' && window ? window.open : undefined
      if (typeof opener !== 'function') {
        fallbackCopy(value, '已复制链接')
        return false
      }
      try {
        window.open(value, '_blank', 'noopener,noreferrer')
        return false
      } catch {
        fallbackCopy(value, '已复制链接')
        return false
      }
    }

    /** 文件地址格式取自 `parseFileAddress`：dsh-resource://file/session/<sessionId>/<path>。 */
    function openFile(ctx, sessionId, path) {
      const sidebar = sidebarService(ctx)
      if (!sidebar || typeof sidebar.openResource !== 'function') {
        fallbackCopy(path, '已复制文件路径')
        return false
      }
      const normalized = String(path).replace(/\\/g, '/').replace(/^\.\//, '')
      const address = `dsh-resource://file/session/${encodeURIComponent(String(sessionId))}/${normalized
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/')}`
      try {
        sidebar.openResource(address)
        return true
      } catch {
        fallbackCopy(path, '已复制文件路径')
        return false
      }
    }

    /** 计划地址取自原生 plan provider：dsh-resource://plan/<sessionId>/<callId>。 */
    function openPlanResource(ctx, sessionId, callId) {
      const sidebar = sidebarService(ctx)
      const address = 'dsh-resource://plan/' + encodeURIComponent(String(sessionId || '')) + '/' + encodeURIComponent(String(callId || ''))
      if (!sidebar || typeof sidebar.openResource !== 'function') {
        fallbackCopy(address, '已复制计划地址')
        return false
      }
      try {
        sidebar.openResource(address)
        return true
      } catch {
        fallbackCopy(address, '已复制计划地址')
        return false
      }
    }

    /* ------------------------------------------------------------------ *
     * 条目菜单（宿主 ui-context-menu 服务）
     *
     * 不再做「定位到对话」：给每条记录提供「更多操作」菜单（行尾 ⋯ 或右键，同一个菜单）。
     * 文件 / URL 行走宿主原生 target（原生菜单动作自动可用），本插件只追加自己的动作；
     * 后台任务 / Skill·MCP 用本插件自定义 target kind，动作全部在这里定义。
     * 宿主负责菜单的渲染、视口定位、键盘导航与焦点归还；本插件只注册贡献者，不占插槽。
     * 拿不到 contextMenus 服务时行尾不显示按钮，其余功能不受影响。
     * ------------------------------------------------------------------ */

    /** 由 apply 注入：宿主 ContextMenus 服务；没有时为 null。 */
    let resolveMenu = () => null

    const MENU_ORDER = 300
    const MENU_GAP_PX = 2
    const TOAST_MS = 2200

    /** 行悬停提示：基础文字 + 「第 N 轮 · 第 S 步」来源信息（菜单里不再放 disabled 信息行，避免假动作）。 */
    function rowTitle(base, turn, step) {
      const text = typeof base === 'string' ? base : ''
      if (typeof turn !== 'number' || !Number.isFinite(turn)) return text
      return text + ' · 第 ' + turn + ' 轮' + (typeof step === 'number' && Number.isFinite(step) ? ' · 第 ' + step + ' 步' : '')
    }

    /** 工作区相对路径（仅用于「复制引用」，不在 UI 上暴露绝对路径）。 */
    function relativePath(path, cwd) {
      const full = String(path === undefined || path === null ? '' : path)
      if (typeof cwd !== 'string' || cwd.length === 0) return full
      const normalizedFull = full.replace(/\//g, '\\')
      const normalizedCwd = String(cwd).replace(/\//g, '\\').replace(/\\$/, '')
      const prefix = normalizedCwd + '\\'
      if (normalizedFull.toLowerCase().startsWith(prefix.toLowerCase())) return normalizedFull.slice(prefix.length)
      return full
    }

    /**
     * 来源行显示拆分：文件名 + 父目录缩写。
     * 仓内路径显示相对父目录；仓库外（或层级过深）去掉盘符后只保留末两段目录，前面加「…\」。
     */
    function sourceRowParts(path, cwd) {
      const normalized = String(relativePath(path, cwd)).replace(/\//g, '\\')
      const absolute = /^[A-Za-z]:\\/.test(normalized)
      const segments = normalized.split('\\').filter((segment) => segment.length > 0)
      const name = segments.length === 0 ? normalized : segments[segments.length - 1]
      let dirs = segments.length <= 1 ? [] : segments.slice(0, -1)
      if (absolute && dirs.length > 0) dirs = dirs.slice(1)
      let prefix = ''
      if (absolute || dirs.length > 2) {
        dirs = dirs.slice(-2)
        prefix = '…\\'
      }
      return { name, dir: dirs.length === 0 ? '' : prefix + dirs.join('\\') }
    }

    /** 网页行显示拆分：域名 + 路径（解析失败时把整串当域名）。 */
    function urlRowParts(url) {
      const raw = String(url === undefined || url === null ? '' : url)
      try {
        const parsed = new URL(raw)
        const path = (parsed.pathname === '/' ? '' : parsed.pathname) + parsed.search + parsed.hash
        return { host: parsed.host, path }
      } catch {
        return { host: raw, path: '' }
      }
    }

    async function writeClipboard(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return
        }
      } catch {
        /* 落到 execCommand */
      }
      if (typeof document !== 'undefined' && document.body) {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.top = '0'
        area.style.left = '0'
        area.style.opacity = '0'
        document.body.appendChild(area)
        try {
          area.select()
          if (typeof document.execCommand === 'function' && document.execCommand('copy')) return
        } finally {
          if (area.parentNode) area.parentNode.removeChild(area)
        }
      }
      throw new Error('clipboard unavailable')
    }

    /** 成功反馈优先走宿主原生轻提示（与原生菜单一致），拿不到服务时退回自绘 toast。 */
    function notify(text, success) {
      const service = (() => {
        try {
          return resolveMenu()
        } catch {
          return null
        }
      })()
      if (service !== null && typeof service.notify === 'function') {
        try {
          service.notify(String(text), success === true)
          return
        } catch {
          /* 落到自绘 toast */
        }
      }
      showToast(text)
    }

    function copyAction(text, okText) {
      return async () => {
        await writeClipboard(String(text))
        notify(okText, true)
      }
    }

    /* ------------------------------------------------------------------ *
     * Skill·MCP 数据源：Skill 目录（打开 SKILL.md）与 MCP 服务器名。
     * ------------------------------------------------------------------ */

    /** Skill 目录按 session 缓存（与原生 /skill 引用同一数据源，失败不缓存）。 */
    const skillCatalogs = new Map()

    function fetchSkillCatalog(sessionId) {
      if (skillCatalogs.has(sessionId)) return skillCatalogs.get(sessionId)
      const pending = (async () => {
        const service = resolveSkills() || (resolveRemote() || {}).skills
        if (!service || typeof service.list !== 'function') throw new Error('skill 目录不可用')
        const result = await service.list({ sessionId })
        if (!result || result.ok !== true) throw new Error('skill 目录不可用')
        const list = result.value && Array.isArray(result.value.skills) ? result.value.skills : []
        const catalog = new Map()
        for (const entry of list) {
          if (entry && typeof entry.name === 'string' && typeof entry.path === 'string' && entry.path.length > 0) {
            catalog.set(entry.name, entry.path)
          }
        }
        return catalog
      })()
      skillCatalogs.set(sessionId, pending)
      pending.catch(() => {
        skillCatalogs.delete(sessionId)
      })
      return pending
    }

    /** 单击 Skill 行：在右栏打开 SKILL.md（与原生引用一致）；取不到路径时复制 `/name`。 */
    async function openSkillReference(sessionId, name) {
      const invocation = '/' + String(name)
      try {
        const catalog = await fetchSkillCatalog(sessionId)
        const path = catalog.get(name)
        if (typeof path !== 'string' || path.length === 0) throw new Error('没有可打开的路径')
        const actions = resolveActions()
        actions.openFile(sessionId, path)
      } catch (error) {
        const message = error && typeof error.message === 'string' ? error.message : ''
        const hint = message === 'skill 目录不可用' ? '（技能目录暂不可用，先复制引用）' : '（该技能没有可打开的文件）'
        try {
          await copyAction(invocation, '已复制 ' + invocation + hint)()
        } catch {
          notify('复制失败', false)
        }
      }
    }

    /** MCP 服务器固定配色：同一服务器在任何会话里颜色一致。 */
    const MCP_SERVER_COLORS = ['#4f8ef7', '#a371f7', '#33a06f', '#d29922', '#e5534b', '#39a4b8', '#d97706', '#8b6cf7']

    function mcpServerColor(server) {
      const text = String(server || '')
      let hash = 0
      for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) >>> 0
      return MCP_SERVER_COLORS[hash % MCP_SERVER_COLORS.length]
    }

    function mcpFullName(server, tool) {
      return 'mcp__' + String(server) + '__' + String(tool)
    }

    /** 单击 MCP 行：复制可直接粘进对话引用的全名。 */
    function copyMcpToolName(value) {
      const text =
        value && typeof value.target === 'string' && value.target.length > 0
          ? value.target
          : mcpFullName(value && value.server, value && value.tool)
      copyAction(text, '已复制 ' + text)().catch(() => notify('复制失败', false))
    }

    function mcpManagerService() {
      const service = resolveMcpManager() || (resolveRemote() || {}).mcpManager
      if (!service || typeof service.restart !== 'function' || typeof service.probe !== 'function') {
        throw new Error('MCP 管理服务不可用')
      }
      return service
    }

    async function restartMcpServer(server) {
      const service = mcpManagerService()
      const result = await service.restart(server)
      if (result && result.ok === false) {
        throw new Error(result.error && result.error.message ? result.error.message : '重启失败')
      }
      notify('已重启服务器 ' + String(server), true)
    }

    async function probeMcpServer(server) {
      const service = mcpManagerService()
      const result = await service.probe(server)
      if (!result || result.ok !== true) {
        throw new Error(result && result.error && result.error.message ? result.error.message : '探活失败')
      }
      const value = result.value || {}
      if (value.ok === true) {
        const count = Array.isArray(value.toolNames) ? value.toolNames.length : 0
        const duration = typeof value.durationMs === 'number' ? Math.round(value.durationMs) : 0
        notify('连通 · ' + count + ' 个工具 · ' + duration + 'ms', true)
      } else {
        notify('探活失败（' + String(value.stage || 'connect') + '）：' + String(value.message || '未知错误'), false)
      }
    }

    /** 文件行追加动作：只有产出行的「复制引用」（其余行原生文件菜单动作已够用）。 */
    function menuActionsForFile(value) {
      if (!value || value.tmSection !== 'artifacts') return []
      const reference = '@' + relativePath(value.path, value.cwd)
      return [
        {
          id: 'process-management.file.copy-reference',
          label: '复制引用',
          icon: { key: 'process-management.copy' },
          separatorBefore: true,
          run: copyAction(reference, '已复制 ' + reference),
          failureLabel: '复制失败',
        },
      ]
    }

    /** 后台任务行：自定义 kind，全部动作都可点（轮次等在行悬停提示里，不放进菜单）。 */
    function menuActionsForJob(value) {
      const actions = [
        {
          id: 'process-management.job.copy-id',
          label: '复制任务 ID',
          icon: { key: 'process-management.job' },
          run: copyAction(value && value.jobId, '已复制任务 ID'),
          failureLabel: '复制失败',
        },
      ]
      if (value && typeof value.label === 'string' && value.label.length > 0) {
        actions.push({
          id: 'process-management.job.copy-label',
          label: '复制任务标题',
          icon: { key: 'process-management.job' },
          run: copyAction(value.label, '已复制任务标题'),
          failureLabel: '复制失败',
        })
      }
      return actions
    }

    function menuActionsForSkill(value) {
      const name = value && typeof value.name === 'string' ? value.name : ''
      const sessionId = value && typeof value.sessionId === 'string' ? value.sessionId : ''
      return [
        {
          id: 'process-management.skill.open',
          label: '打开 SKILL.md',
          icon: { key: 'process-management.skill' },
          run: () => openSkillReference(sessionId, name),
          failureLabel: '打开失败',
        },
        {
          id: 'process-management.skill.copy-invocation',
          label: '复制 /' + name,
          icon: { key: 'process-management.copy' },
          run: copyAction('/' + name, '已复制 /' + name),
          failureLabel: '复制失败',
        },
        {
          id: 'process-management.skill.copy-name',
          label: '复制名称',
          icon: { key: 'process-management.copy' },
          run: copyAction(name, '已复制 ' + name),
          failureLabel: '复制失败',
        },
      ]
    }

    function menuActionsForMcp(value) {
      const server = value && typeof value.server === 'string' ? value.server : ''
      const tool = value && typeof value.tool === 'string' ? value.tool : ''
      const target = value && typeof value.target === 'string' && value.target.length > 0 ? value.target : mcpFullName(server, tool)
      return [
        {
          id: 'process-management.mcp.copy-tool',
          label: '复制工具名',
          icon: { key: 'process-management.copy' },
          run: copyAction(target, '已复制 ' + target),
          failureLabel: '复制失败',
        },
        {
          id: 'process-management.mcp.copy-server',
          label: '复制服务器名',
          icon: { key: 'process-management.copy' },
          run: copyAction(server, '已复制 ' + server),
          failureLabel: '复制失败',
        },
        {
          id: 'process-management.mcp.restart',
          label: '重启服务器',
          icon: { key: 'process-management.restart' },
          separatorBefore: true,
          run: () => restartMcpServer(server),
          failureLabel: '重启失败',
        },
        {
          id: 'process-management.mcp.probe',
          label: '探活',
          icon: { key: 'process-management.probe' },
          run: () => probeMcpServer(server),
          failureLabel: '探活失败',
        },
      ]
    }

    /** 单击行尾按钮 / 右键行：打开宿主菜单，坐标取事件位置，键盘触发时取按钮底部。 */
    function openMenuFor(target, event) {
      const service = resolveMenu()
      if (service === null || typeof service.open !== 'function') return
      let point = { x: 0, y: 0 }
      try {
        if (event && typeof event.preventDefault === 'function') event.preventDefault()
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
        const hasPointer =
          event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY) && (event.clientX !== 0 || event.clientY !== 0)
        if (hasPointer) {
          point = { x: event.clientX, y: event.clientY }
        } else {
          const element = event && event.currentTarget
          const rect = element && typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null
          if (rect) point = { x: rect.left, y: rect.bottom + MENU_GAP_PX }
        }
        const pending = service.open(target, point)
        if (pending !== undefined && pending !== null && typeof pending.catch === 'function') pending.catch(() => {})
      } catch {
        showToast('菜单服务不可用')
      }
    }

    /** 菜单服务是否可用（渲染时决定行尾是否给「更多操作」按钮）。 */
    function menuReady() {
      try {
        return resolveMenu() !== null
      } catch {
        return false
      }
    }

    let toastTimer = null
    function showToast(text) {
      if (typeof document === 'undefined' || !document.body) return
      let node = document.getElementById('tm-toast')
      if (node === null) {
        node = document.createElement('div')
        node.id = 'tm-toast'
        node.className = 'tm-toast'
        document.body.appendChild(node)
      }
      node.textContent = String(text)
      if (toastTimer !== null) clearTimeout(toastTimer)
      toastTimer = setTimeout(() => {
        if (node !== null && node.parentNode) node.parentNode.removeChild(node)
      }, TOAST_MS)
    }

    function basename(path) {
      const text = String(path || '')
      const index = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'))
      return index >= 0 ? text.slice(index + 1) : text
    }

    function extensionOf(path) {
      const name = basename(path)
      const index = name.lastIndexOf('.')
      if (index <= 0 || index === name.length - 1) return ''
      return name.slice(index + 1).toLowerCase()
    }

    function stripPrefix(target, prefix) {
      const text = String(target || '')
      return text.startsWith(prefix) ? text.slice(prefix.length) : text
    }

    const JOB_LABEL = { running: '运行中', stopping: '停止中', completed: '已完成', killed: '已停止', failed: '失败' }

    /** 计划提交时间（epoch ms）：当天显示 HH:MM，跨天显示 M月D日 HH:MM。 */
    function formatClock(ts) {
      if (typeof ts !== 'number' || ts <= 0) return ''
      const date = new Date(ts)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (value) => (value < 10 ? '0' + value : String(value))
      const clock = pad(date.getHours()) + ':' + pad(date.getMinutes())
      const now = new Date()
      if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
        return '今天 ' + clock
      }
      return date.getMonth() + 1 + '月' + date.getDate() + '日 ' + clock
    }

    /** 「N 分钟前更新」：目标条用；时间戳来自原生 goal 投影 updatedAt。 */
    function formatAgo(ts) {
      if (typeof ts !== 'number' || ts <= 0) return ''
      const diff = Date.now() - ts
      if (diff < 0) return '刚刚更新'
      if (diff < 60000) return '刚刚更新'
      if (diff < 3600000) return String(Math.floor(diff / 60000)) + ' 分钟前更新'
      if (diff < 86400000) return String(Math.floor(diff / 3600000)) + ' 小时前更新'
      return String(Math.floor(diff / 86400000)) + ' 天前更新'
    }

    /** 计划卡/列表的等待时长（不含「前」字）：刚刚 / N 分钟 / N 小时 / N 天。 */
    function formatAge(ts) {
      if (typeof ts !== 'number' || ts <= 0) return ''
      const diff = Date.now() - ts
      if (diff < 0) return ''
      if (diff < 60000) return '刚刚'
      if (diff < 3600000) return String(Math.floor(diff / 60000)) + ' 分钟'
      if (diff < 86400000) return String(Math.floor(diff / 3600000)) + ' 小时'
      return String(Math.floor(diff / 86400000)) + ' 天'
    }

    /**
     * 进度数据：优先用原生 todos 投影（本轮，下一轮开始清空）；
     * 为空时回退到 Host 记录的上一次 todo/write 快照。
     * 快照会滞后（用户插话 / 开新轮 / 本轮结束），这里只陈述事实，不假装实时。
     */
    function progressData(todos, lastTodos, activity) {
      const liveUserAt = activity && typeof activity.lastUserAt === 'number' ? activity.lastUserAt : null
      const todoWriteAt = activity && typeof activity.todoWriteAt === 'number' ? activity.todoWriteAt : null
      if (Array.isArray(todos) && todos.length > 0) {
        // 本轮清单：用户其后插话且模型没有再写清单，则进行中项也可能已不成立。
        const notes = liveUserAt !== null && todoWriteAt !== null && liveUserAt > todoWriteAt ? ['用户其后有新消息，清单未再更新'] : []
        return { items: todos, label: '本轮执行', stale: notes.length > 0, notes: notes }
      }
      if (lastTodos === null || typeof lastTodos !== 'object') return null
      if (!Array.isArray(lastTodos.items) || lastTodos.items.length === 0) return null
      const turn = typeof lastTodos.turn === 'number' ? lastTodos.turn : 0
      const at = typeof lastTodos.at === 'number' ? lastTodos.at : null
      const currentTurn = activity && typeof activity.currentTurn === 'number' ? activity.currentTurn : null
      const turnActive = !!(activity && activity.turnActive)
      const lastUserAt = activity && typeof activity.lastUserAt === 'number' ? activity.lastUserAt : null
      const notes = []
      if (currentTurn !== null && currentTurn > turn) {
        notes.push('清单停在「第 ' + turn + ' 轮」，当前已进入第 ' + currentTurn + ' 轮')
      } else if (lastUserAt !== null && (at === null || lastUserAt > at)) {
        notes.push('用户其后有新消息，清单未再更新')
      } else if (!turnActive) {
        notes.push('该轮已结束，进行中项未再更新')
      }
      return { items: lastTodos.items, label: '第 ' + turn + ' 轮执行', stale: notes.length > 0, notes: notes }
    }

    /** 待办进度卡（原生 TodoPanel 的信息层级）：标题行 + 分段条 + 前 4 项可展开。 */
    function TodoProgress({ items, label, stale, notes }) {
      const [expanded, setExpanded] = React.useState(false)
      if (!Array.isArray(items) || items.length === 0) return null
      const total = items.length
      let done = 0
      let ongoing = 0
      for (const item of items) {
        if (item.status === 'completed') done += 1
        else if (item.status === 'in_progress') ongoing += 1
      }
      const pending = total - done - ongoing
      const counts = []
      if (done > 0) counts.push('完成 ' + done)
      if (ongoing > 0) counts.push((stale ? '未确认 ' : '进行中 ') + ongoing)
      if (pending > 0) counts.push('待处理 ' + pending)
      const shown = expanded ? items : items.slice(0, 4)
      return h(
        'div',
        { className: stale ? 'tm-progcard tm-progcard-stale' : 'tm-progcard' },
        h(
          'div',
          { className: 'tm-proghead' },
          h('span', { className: 'tm-proghead-icon' }, h(Icon, { name: 'todo', size: 13 })),
          h('span', { className: 'tm-progtitle' }, label),
          h('span', { className: 'tm-progcounts' }, counts.join(' · ')),
        ),
        stale && Array.isArray(notes) && notes.length > 0
          ? h('div', { className: 'tm-prognote', title: notes.join('；') }, notes[0])
          : null,
        h(
          'div',
          { className: 'tm-segbar', title: '完成 ' + done + ' / 共 ' + total },
          done > 0 ? h('span', { className: 'tm-seg tm-seg-done', style: { width: (done / total) * 100 + '%' } }) : null,
          ongoing > 0 ? h('span', { className: 'tm-seg tm-seg-ongoing', style: { width: (ongoing / total) * 100 + '%' } }) : null,
        ),
        h(
          'div',
          { className: 'tm-todolist' },
          ...shown.map((item, index) =>
            h(
              'div',
              { key: String(index), className: item.status === 'completed' ? 'tm-todoitem tm-tododone' : 'tm-todoitem' },
              h('span', {
                className:
                  'tm-tododot ' +
                  (item.status === 'completed'
                    ? 'tm-tododot-completed'
                    : item.status === 'in_progress'
                      ? stale
                        ? 'tm-tododot-unclear'
                        : 'tm-tododot-ongoing'
                      : 'tm-tododot-pending'),
              }),
              h('span', { className: 'tm-todotext', title: item.content }, item.content),
            ),
          ),
        ),
        total > 4
          ? h(
              'button',
              { type: 'button', className: 'tm-progmore', onClick: () => setExpanded((value) => !value) },
              expanded ? '收起' : '全部 ' + total + ' 项',
            )
          : null,
      )
    }

    /* ------------------------------------------------------------------ *
     * 通用组件
     * ------------------------------------------------------------------ */

    function SectionHead({ title, hint, first }) {
      return h(
        'div',
        { className: first ? 'tm-head tm-head-first' : 'tm-head' },
        h('span', { className: 'tm-headlabel' }, title),
        hint === undefined || hint === null || hint === '' ? null : h('span', { className: 'tm-headhint' }, hint),
      )
    }

    function Empty({ text }) {
      return h('div', { className: 'tm-empty' }, text)
    }

    /** 行尾「更多操作」按钮：单击弹出与右键相同的菜单（原生 ContextMenuButton 同款行为）。 */
    function DotsBtn({ onClick, onContextMenu }) {
      return h(
        'button',
        {
          type: 'button',
          className: 'tm-dotsbtn',
          title: '更多操作',
          'aria-label': '更多操作',
          onPointerDown: (event) => {
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
          },
          onClick,
          onContextMenu,
        },
        h(Icon, { name: 'more' }),
      )
    }

    /**
     * 点击行（文件树同款 button 行）；带 menu 时拆成「主按钮 + 更多操作」。
     * 行上右键、行尾按钮单击打开同一个菜单；目标对象由各分区按行构造。
     */
    function Row({ children, title, onClick, menu, className }) {
      const base = className ? 'tm-row ' + className : 'tm-row'
      const withMenu = menu !== undefined && menu !== null && menuReady()
      if (!withMenu) {
        if (onClick === undefined) return h('div', { className: base, title: title ?? undefined }, children)
        return h('button', { type: 'button', className: base, title: title ?? undefined, onClick }, children)
      }
      const main =
        onClick === undefined
          ? h('div', { className: 'tm-rowmain' }, children)
          : h('button', { type: 'button', className: 'tm-rowmain', onClick }, children)
      return h(
        'div',
        {
          className: (base + ' tm-row-split').trim(),
          title: title ?? undefined,
          onContextMenu: (event) => openMenuFor(menu, event),
        },
        main,
        h(DotsBtn, {
          onClick: (event) => openMenuFor(menu, event),
          onContextMenu: (event) => openMenuFor(menu, event),
        }),
      )
    }

    /**
     * 列表展开/收起：默认 6 项；点「另有 N 项」展开为约 10 行高的可滚动视口，
     * 再点「收起」回到 6 项。items 为任意元素数组，renderRow 负责生成行。
     */
    function ExpandList({ items, renderRow, moreText }) {
      const [expanded, setExpanded] = React.useState(false)
      if (items.length === 0) return null
      const shown = expanded ? items : items.slice(0, PREVIEW_LIMIT)
      const scrollable = expanded && items.length > EXPANDED_ROWS
      return h(
        React.Fragment,
        null,
        h('div', { className: scrollable ? 'tm-list tm-list-scroll' : 'tm-list' }, ...shown.map(renderRow)),
        items.length > PREVIEW_LIMIT
          ? h(
              'button',
              { type: 'button', className: 'tm-more', onClick: () => setExpanded((value) => !value) },
              expanded ? '收起' : moreText,
            )
          : null,
      )
    }

    function SectionList({ title, hint, first, items, empty, footer, renderRow, hideEmpty }) {
      if (items.length === 0 && hideEmpty) return null
      return h(
        React.Fragment,
        null,
        h(SectionHead, { title, hint, first }),
        items.length === 0 ? h(Empty, { text: empty }) : h(ExpandList, { items, renderRow, moreText: footer }),
      )
    }

    /* ------------------------------------------------------------------ *
     * 目标进度（目标与相位由原生 GoalBar 常驻展示，这里只留进度，不重复）
     * ------------------------------------------------------------------ */


    function GoalSection({ projection, todos, lastTodos, activity, hideEmpty }) {
      const goal = projection === undefined || projection === null ? projection : projection.goal
      if (goal === undefined || goal === null) {
        if (hideEmpty) return null
        return h(
          React.Fragment,
          null,
          h(SectionHead, { title: '目标进度', first: true }),
          h(Empty, { text: goal === undefined ? '目标能力不可用' : '输入 /goal <目标描述> 开启一个跨轮次的目标' }),
        )
      }

      const roundsStarted = typeof projection.roundsStarted === 'number' ? projection.roundsStarted : 0
      const updated = typeof projection.updatedAt === 'number' ? formatAgo(projection.updatedAt) : ''
      const progress = progressData(todos, lastTodos, activity)
      if (progress !== null && typeof goal.phase === 'string' && goal.phase !== 'active') {
        const phaseText = { paused: '目标已暂停', blocked: '目标受阻', complete: '目标已完成' }[goal.phase]
        if (phaseText) {
          progress.stale = true
          progress.notes = [phaseText + '，清单可能不是现状'].concat(progress.notes)
        }
      }

      return h(
        React.Fragment,
        null,
        h(SectionHead, { title: '目标进度', first: true }),
        h(
          'div',
          { className: 'tm-goalprog' },
          h('span', {
            className: 'tm-goalrounds',
            title: '目标已自动续跑 ' + roundsStarted + ' 回合，上限 ' + goal.maxGoalRounds + '（创建目标时设定）',
          },
            h('span', { className: 'tm-goaldot' + (goal.phase === 'active' ? '' : ' tm-goaldot-quiet') }),
            String(roundsStarted) + ' 回合',
          ),
          updated ? h('span', { className: 'tm-goalago' }, updated) : null,
        ),
        goal.blockedReason ? h('div', { className: 'tm-goalerror' }, goal.blockedReason.message) : null,
        progress ? h(TodoProgress, { items: progress.items, label: progress.label, stale: progress.stale, notes: progress.notes }) : null,
      )
    }
    /* ------------------------------------------------------------------ *
     * 计划模式（原生 PlanCard 卡）
     * ------------------------------------------------------------------ */


    function PlanSection({ plan, plans, sessionId, run, remote, actions, hideEmpty }) {
      const [listOpen, setListOpen] = React.useState(false)
      if (plan === undefined || plan === null) {
        if (hideEmpty) return null
        return h(
          React.Fragment,
          null,
          h(SectionHead, { title: '计划模式' }),
          h(Empty, { text: '计划能力不可用' }),
        )
      }

      const pending = !!plan.pending
      const active = !!plan.active
      const entries = Array.isArray(plans) ? plans : []
      const latest = entries.length > 0 ? entries[0] : null
      // 状态只取日志事实（exit_plan_mode 的 tool/result）：已批准 / 跳过执行 / 未知兜底。
      // keep-planning 的 throw 与 dismissed 在真实日志里无法可靠区分（本机 16 次审阅无一条 keep-planning），
      // 故两者都叫「跳过执行」，仅在悬停里陈述各自的事实。
      // 不推断「被新版本取代」——跨轮无法证明新计划是同一计划的迭代，只在非批准条目里
      // 陈述「其后又提交了新计划」这一事实。
      const STATUS = {
        approved: { text: '已批准', tone: 'done', title: '已批准，计划模式随之退出' },
        rejected: { text: '跳过执行', tone: 'off', title: '你要求继续规划，计划模式仍然开启' },
        dismissed: { text: '跳过执行', tone: 'off', title: '跳过审阅、直接回复，计划模式仍然开启' },
        error: { text: '未知', tone: 'off', title: '无法识别审阅结果（宿主文案可能已改版）' },
        unknown: { text: '未知', tone: 'off', title: '无法识别审阅结果（宿主文案可能已改版）' },
      }
      const statusOf = (entry) => {
        const outcome = entry && entry.outcome
        const base = STATUS[outcome]
        if (!base) return { text: '待审阅', tone: 'todo', title: '等待你在计划审阅里批准或讨论' }
        if (outcome === 'rejected' && entry.feedback) {
          return { ...base, title: '你要求继续规划 · 反馈：' + entry.feedback }
        }
        return base
      }
      const noteOf = (entry, index) => {
        const status = statusOf(entry)
        const parts = []
        if (!entry.outcome && entry.at) {
          const age = formatAge(entry.at)
          if (age) parts.push('已 ' + age)
        }
        if (status.tone !== 'done' && index > 0) {
          const newer = entries[index - 1]
          if (newer && typeof newer.turn === 'number') {
            parts.push(
              newer.turn === entry.turn ? '同轮又提交了新计划' : '其后第 ' + newer.turn + ' 轮又提交了新计划',
            )
          }
        }
        return parts.join(' · ')
      }
      const hint = latest ? statusOf(latest).text : active ? '已开启' : '未开启'
      const off = () => {
        const commands = resolveCommands() ?? safeRemoteNamespace(remote, 'commands')
        if (!commands || typeof commands.execute !== 'function') {
          run(() => ({ ok: false, error: { message: '命令服务不可用' } }))
          return
        }
        run(() => commands.execute(sessionId, '/plan off', []))
      }
      const openPlan = (entry) => {
        if (actions && typeof actions.openPlan === 'function') actions.openPlan(sessionId, entry.callId)
      }
      // 计划是「交付物」：自身没有进度；状态只取 exit_plan_mode 的审阅结局，
      // 不复算 todos 完成度（那是「任务目标 · 待办进度卡」的职责，避免两处同数）。
      const startPlan = () => {
        const commands = resolveCommands() ?? safeRemoteNamespace(remote, 'commands')
        if (!commands || typeof commands.execute !== 'function') {
          run(() => ({ ok: false, error: { message: '命令服务不可用' } }))
          return
        }
        run(() => commands.execute(sessionId, '/plan', []))
      }

      const children = []
      if (active || pending) {
        children.push(
          h(
            'div',
            { className: 'tm-planchips' },
            h(
              'button',
              {
                type: 'button',
                className: 'tm-planchip',
                title: pending ? '切换生效中 · 点击退出计划模式' : '计划中 · 点击退出计划模式',
                onClick: pending ? undefined : off,
              },
              h(Icon, { name: 'plan', size: 13 }),
              h('span', null, pending ? '切换中' : '计划中'),
              h('span', { className: 'tm-planchip-x' }, h(Icon, { name: 'close', size: 10 })),
            ),
            latest ? h('span', { className: 'tm-planchipnote' }, '第 ' + latest.turn + ' 轮提交') : null,
          ),
        )
      }

      if (latest) {
        const latestStatus = statusOf(latest)
        const latestAge = latest.outcome ? '' : latest.at ? formatAge(latest.at) : ''
        children.push(
          h(
            'div',
            { className: 'tm-card' },
            h('span', { className: 'tm-cardtile' }, h(FileGlyph, { path: 'plan.md', size: 20 })),
            h(
              'div',
              { className: 'tm-cardbody' },
              h('span', { className: 'tm-cardtitle', title: latest.title }, latest.title),
              h(
                'span',
                { className: 'tm-carddesc', title: latestStatus.title },
                '第 ' + latest.turn + ' 轮提交 · ' + latestStatus.text + (latestAge ? ' · 已 ' + latestAge : ''),
              ),
            ),
            h('button', { type: 'button', className: 'tm-plancard-open', onClick: () => openPlan(latest) }, '打开'),
          ),
        )
        if (entries.length > 1) {
          children.push(
            h(
              'button',
              {
                type: 'button',
                className: 'tm-more tm-planmore',
                onClick: () => setListOpen((value) => !value),
              },
              listOpen ? '收起' : '全部计划 ' + entries.length,
            ),
          )
          if (listOpen) {
            children.push(
              h(
                'div',
                { className: 'tm-planlist' },
                ...entries.map((entry, index) =>
                  h(
                    'div',
                    { key: entry.callId || String(index), className: 'tm-planrow' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'tm-planrow-main',
                        title: entry.title,
                        onClick: () => openPlan(entry),
                      },
                      h('span', { className: 'tm-planrow-title' }, entry.title),
                      h(
                        'span',
                        { className: 'tm-planrow-meta' },
                        h('span', { className: 'tm-planrow-turn' }, '第 ' + entry.turn + ' 轮'),
                        entry.at ? h('span', { className: 'tm-planrow-time' }, formatClock(entry.at)) : null,
                        h(
                          'span',
                          {
                            className: 'tm-planrow-status tm-planrow-' + statusOf(entry).tone,
                            title: statusOf(entry).title,
                          },
                          statusOf(entry).text,
                        ),
                      ),
                    ),
                    noteOf(entry, index) ? h('div', { className: 'tm-planrow-note' }, noteOf(entry, index)) : null,
                  ),
                ),
              ),
            )
          }
        }
      } else {
        const desc = active
          ? '期间只规划、不改文件；产出需先批准'
          : '在输入框输入 /plan 进入计划模式；提交后会在这里显示最近计划'
        children.push(
          h(
            'div',
            { className: 'tm-card' },
            h('span', { className: 'tm-cardtile' }, h(Icon, { name: 'plan', size: 20 })),
            h('div', { className: 'tm-cardbody' }, h('span', { className: 'tm-cardtitle' }, '计划模式'), h('span', { className: 'tm-carddesc', title: desc }, desc)),
            active || pending
              ? h('button', { type: 'button', className: 'tm-planbtn', onClick: off }, '退出')
              : h('button', { type: 'button', className: 'tm-planbtn', onClick: startPlan }, '进入计划模式'),
          ),
        )
      }

      return h(React.Fragment, null, h(SectionHead, { title: '计划模式', hint }), ...children)
    }
    /* ------------------------------------------------------------------ *
     * 产出（原生文件树行）
     * ------------------------------------------------------------------ */

    function ArtifactsSection({ items, delivered, sessionId, actions, cwd, hideEmpty }) {
      const rows = artifactRows(items, delivered)
      return h(SectionList, {
        title: '产出',
        hint: `${rows.length}`,
        hideEmpty,
        items: rows,
        empty: '本会话暂无写入或编辑的文件',
        footer: `另有 ${rows.length - PREVIEW_LIMIT} 个文件`,
        renderRow: (item, index) => {
          const missing = item.exists === false
          return h(
            Row,
            {
              key: `${normalizePath(item.path)}|${index}`,
              className: missing ? 'tm-row-missing' : undefined,
              title: rowTitle(item.path, item.turn, item.step) + (missing ? ' · 文件已不存在' : ''),
              onClick: missing
                ? () => fallbackCopy(item.path, '文件已不存在，已复制路径')
                : () => actions.openFile(sessionId, item.path),
              menu: {
                kind: 'file',
                value: {
                  tmRow: 'file',
                  tmSection: 'artifacts',
                  sessionId,
                  cwd,
                  path: relativePath(item.path, cwd),
                  turn: item.turn === undefined ? null : item.turn,
                  step: item.step === undefined ? null : item.step,
                  callId: item.callId === undefined ? null : item.callId,
                },
              },
            },
            h('span', { className: 'tm-fileicon' }, h(FileGlyph, { path: item.path })),
            h('span', { className: 'tm-name tm-name-shrink' }, basename(item.path)),
            h(
              'span',
              { className: 'tm-chips' },
              missing
                ? h('span', { className: 'tm-chip tm-chip-state-missing' }, '已删除')
                : h('span', { className: 'tm-chip ' + STATE_CHIP_CLASS[item.state] }, item.state),
              h('span', { className: 'tm-chip ' + TYPE_CHIP_CLASS[item.state] }, item.type),
            ),
          )
        },
      })
    }

    /* ------------------------------------------------------------------ *
     * 来源（原生引用行：文件=回形针，网址=链接）
     * ------------------------------------------------------------------ */

    function SourcesSection({ items, sessionId, actions, cwd, hideEmpty }) {
      // 来源只放文件引用；网址统一进「网页」区（Host 不再重复写入来源）。
      const files = items.filter((item) => item.kind === 'file')
      return h(SectionList, {
        title: '来源',
        hint: `${files.length}`,
        hideEmpty,
        items: files,
        empty: '本会话暂无文件引用',
        footer: `另有 ${files.length - PREVIEW_LIMIT} 个文件`,
        renderRow: (item, index) => {
          const path = stripPrefix(String(item.target || ''), 'file:')
          const parts = sourceRowParts(path, cwd)
          const missing = item.exists === false
          return h(
            Row,
            {
              key: `${item.target}|${index}`,
              className: missing ? 'tm-row-missing' : undefined,
              title: rowTitle(missing ? `文件已不存在 ${path}` : `打开 ${path}`, item.turn, item.step),
              onClick: missing
                ? () => fallbackCopy(path, '文件已不存在，已复制路径')
                : () => actions.openFile(sessionId, path),
              menu: {
                kind: 'file',
                value: {
                  tmRow: 'file',
                  tmSection: 'sources',
                  sessionId,
                  cwd,
                  path: relativePath(path, cwd),
                  turn: item.turn === undefined ? null : item.turn,
                  step: item.step === undefined ? null : item.step,
                },
              },
            },
            h('span', { className: 'tm-fileicon' }, h(FileGlyph, { path })),
            h('span', { className: 'tm-name' }, parts.name),
            parts.dir === '' ? null : h('span', { className: 'tm-dir' }, parts.dir),
            missing ? h('span', { className: 'tm-chip tm-chip-state-missing' }, '已删除') : null,
            item.count > 1 ? h('span', { className: 'tm-meta' }, `×${item.count}`) : null,
          )
        },
      })
    }

    /* ------------------------------------------------------------------ *
     * 网页（原生 web 行：域名 + 路径）
     * ------------------------------------------------------------------ */

    function PagesSection({ items, sessionId, actions, hideEmpty }) {
      return h(SectionList, {
        title: '网页',
        hint: `${items.length}`,
        hideEmpty,
        items,
        empty: '本会话暂无网页访问',
        footer: `另有 ${items.length - PREVIEW_LIMIT} 个网页`,
        renderRow: (item, index) => {
          const parts = urlRowParts(item.url)
          return h(
            Row,
            {
              key: `${item.url}|${index}`,
              title: rowTitle(`打开 ${item.url}`, item.turn, item.step),
              onClick: () => actions.openLink(item.url),
              menu: {
                kind: 'url',
                value: {
                  tmRow: 'url',
                  sessionId,
                  url: item.url,
                  turn: item.turn === undefined ? null : item.turn,
                  step: item.step === undefined ? null : item.step,
                },
              },
            },
            h('span', { className: 'tm-glyph', style: { color: 'var(--dsw-alias-state-business-primary, #4f8ef7)' } }, h(Icon, { name: 'globe' })),
            h('span', { className: 'tm-name' }, parts.host),
            parts.path === '' ? null : h('span', { className: 'tm-dir' }, parts.path),
            item.count > 1 ? h('span', { className: 'tm-meta' }, `×${item.count}`) : null,
          )
        },
      })
    }

    /* ------------------------------------------------------------------ *
     * 后台任务（原生 JobListAction 行）
     * ------------------------------------------------------------------ */

    function useNow(active) {
      const [now, setNow] = React.useState(0)
      React.useEffect(() => {
        if (!active) return undefined
        setNow(Date.now())
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [active])
      return active ? now : 0
    }

    /** 原生 formatDuration：Xs / XmYYs / XhYYm。 */
    function formatDuration(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      const minutes = Math.floor(total / 60)
      if (minutes === 0) return `${total}s`
      if (minutes < 60) return `${minutes}m${String(total % 60).padStart(2, '0')}s`
      return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}m`
    }

    /** 任务行菜单 target（自定义 kind，动作由本插件的贡献者提供）。 */
    function jobMenuTarget(item) {
      return {
        kind: 'processManagement.job',
        value: {
          jobId: item.jobId,
          label: item.label,
          kind: item.kind,
          status: item.status,
          turn: item.turn === undefined ? null : item.turn,
          step: item.step === undefined ? null : item.step,
        },
      }
    }

    /** 任务标签清洗：去掉开头连续的 `cd '<路径>';` 前缀并折叠空白，只影响展示。 */
    function cleanJobLabel(label) {
      let text = String(label === undefined || label === null ? '' : label).replace(/\s+/g, ' ').trim()
      for (;;) {
        const next = text.replace(/^cd\s+(?:'[^']*'|"[^"]*"|[^;&]+?)\s*(?:;|&&)\s*/i, '')
        if (next === text) break
        text = next.trim()
      }
      return text
    }

    function isLiveJobStatus(status) {
      return status === 'running' || status === 'stopping'
    }

    /** 命令类任务不重复显示 kind 徽章（所有行都是 pwsh 时不占位）。 */
    function isCommandKind(kind) {
      const text = String(kind === undefined || kind === null ? '' : kind)
      return /pwsh|powershell|shell|bash|zsh|cmd|terminal|command|exec/i.test(text)
    }

    function jobCommandText(item) {
      const text = cleanJobLabel(item.label)
      return text.length > 0 ? text : String(item.jobId)
    }

    function jobTurnText(turn, step) {
      if (typeof turn !== 'number' || !Number.isFinite(turn)) return '—'
      return '第 ' + turn + ' 轮' + (typeof step === 'number' && Number.isFinite(step) ? ' · 第 ' + step + ' 步' : '')
    }

    function jobTimeText(value) {
      const ms = Number(value)
      if (!Number.isFinite(ms) || ms <= 0) return '—'
      const date = new Date(ms)
      const pad = (n) => String(n).padStart(2, '0')
      return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
    }

    /** 运行中按开始时间升序排在前面；已结束保持投影顺序（最新在前）。 */
    function orderedJobItems(items) {
      const live = []
      const rest = []
      for (const item of items) {
        if (isLiveJobStatus(item.status)) live.push(item)
        else rest.push(item)
      }
      live.sort((a, b) => {
        const sa = Number(a.startedAt)
        const sb = Number(b.startedAt)
        const okA = Number.isFinite(sa)
        const okB = Number.isFinite(sb)
        if (!okA && !okB) return 0
        if (!okA) return 1
        if (!okB) return -1
        return sa - sb
      })
      return live.concat(rest)
    }

    function jobElapsedText(item, now) {
      const started = Number(item.startedAt)
      if (!Number.isFinite(started) || started <= 0) return ''
      if (isLiveJobStatus(item.status)) return now ? formatDuration(now - started) : ''
      const finished = Number(item.finishedAt)
      if (!Number.isFinite(finished) || finished <= 0) return ''
      return formatDuration(finished - started)
    }

    function JobItem({ item, now }) {
      const [open, setOpen] = React.useState(false)
      const live = isLiveJobStatus(item.status)
      const menu = menuReady() ? jobMenuTarget(item) : null
      const elapsed = jobElapsedText(item, now)
      const dispatchMenu = (event) => openMenuFor(menu, event)
      const toggle = () => setOpen((value) => !value)
      const row = h(
        'div',
        {
          className: (live ? 'tm-jobrow tm-jobrow-live' : 'tm-jobrow') + (open ? ' tm-jobrow-open' : ''),
          title: rowTitle(item.jobId, item.turn, item.step),
          role: 'button',
          tabIndex: 0,
          'aria-expanded': open ? 'true' : 'false',
          onClick: toggle,
          onKeyDown: (event) => {
            if (!event) return
            if (event.key !== 'Enter' && event.key !== ' ') return
            if (typeof event.preventDefault === 'function') event.preventDefault()
            toggle()
          },
          onContextMenu:
            menu === null
              ? undefined
              : (event) => {
                  if (event && typeof event.preventDefault === 'function') event.preventDefault()
                  if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                  openMenuFor(menu, event)
                },
        },
        h('span', { className: 'tm-glyph' }, h(StatusIcon, { status: item.status })),
        live
          ? h(
              'span',
              { className: 'tm-jobbody' },
              h('span', { className: 'tm-joblabel tm-joblabel-main' }, jobCommandText(item)),
              h(
                'span',
                { className: 'tm-jobmeta' },
                item.kind && !isCommandKind(item.kind) ? h('span', { className: 'tm-kind' }, String(item.kind)) : null,
                h('span', { className: 'tm-jobstate' }, JOB_LABEL[item.status] ?? String(item.status)),
                elapsed ? h('span', { className: 'tm-jobduration' }, '· ' + elapsed) : null,
              ),
            )
          : h(
              React.Fragment,
              null,
              h('span', { className: 'tm-joblabel tm-joblabel-main' }, jobCommandText(item)),
              h(
                'span',
                { className: 'tm-jobstatus' },
                (JOB_LABEL[item.status] ?? String(item.status)) + (item.detail ? ' · ' + item.detail : ''),
              ),
              elapsed ? h('span', { className: 'tm-jobduration' }, elapsed) : null,
            ),
        menu === null
          ? null
          : h(DotsBtn, {
              onClick: (event) => {
                if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                dispatchMenu(event)
              },
              onContextMenu: (event) => {
                if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                dispatchMenu(event)
              },
            }),
      )
      const detail = open
        ? h(
            'div',
            { className: 'tm-jobdetail' },
            h('pre', { className: 'tm-jobcmd' }, String(item.label || item.jobId || '')),
            h(
              'span',
              { className: 'tm-jobdetailmeta' },
              h('span', null, '状态：' + (JOB_LABEL[item.status] ?? String(item.status)) + (item.detail ? ' · ' + item.detail : '')),
              h('span', null, '耗时：' + (elapsed || '—')),
              h('span', null, '开始：' + jobTimeText(item.startedAt)),
              h('span', null, '结束：' + jobTimeText(item.finishedAt)),
              h('span', null, '轮次：' + jobTurnText(item.turn, item.step)),
              h('span', null, 'jobId：' + String(item.jobId)),
            ),
            h(
              'span',
              { className: 'tm-jobdetailbtns' },
              h('button', { type: 'button', className: 'tm-detailbtn', onClick: copyAction(String(item.label || item.jobId || ''), '命令已复制') }, '复制命令'),
              h('button', { type: 'button', className: 'tm-detailbtn', onClick: copyAction(String(item.jobId), 'jobId 已复制') }, '复制 jobId'),
            ),
          )
        : null
      return h('div', { key: item.jobId, className: 'tm-jobitem' }, row, detail)
    }

    function JobsSection({ items, hideEmpty }) {
      const ordered = orderedJobItems(items)
      const runningCount = ordered.filter((item) => isLiveJobStatus(item.status)).length
      // 有运行中任务时每秒重渲染一次，用于刷新「已运行」时长。
      const now = useNow(runningCount > 0)
      if (items.length === 0 && hideEmpty) return null
      return h(
        React.Fragment,
        null,
        h(SectionHead, {
          title: '后台任务',
          hint: runningCount > 0 ? `${runningCount} 运行中` : `${items.length}`,
        }),
        items.length === 0
          ? h(Empty, { text: '本会话暂无后台任务' })
          : h(ExpandList, {
              items: ordered,
              moreText: `另有 ${Math.max(0, ordered.length - PREVIEW_LIMIT)} 个任务`,
              renderRow: (item) => h(JobItem, { key: item.jobId, item, now }),
            }),
      )
    }

    /* ------------------------------------------------------------------ *
     * Skill · MCP（原生 SkillRow 行）
     * ------------------------------------------------------------------ */

    /** Skill 行菜单 target。 */
    function skillMenuTarget(item, sessionId) {
      return {
        kind: 'processManagement.skill',
        value: {
          name: item.name,
          sessionId,
          count: item.count,
          turn: item.turn === undefined ? null : item.turn,
          step: item.step === undefined ? null : item.step,
        },
      }
    }

    /** MCP 行菜单 target。 */
    function mcpMenuTarget(item) {
      return {
        kind: 'processManagement.mcp',
        value: {
          server: item.server,
          tool: item.tool,
          target: item.target,
          count: item.count,
          turn: item.turn === undefined ? null : item.turn,
          step: item.step === undefined ? null : item.step,
        },
      }
    }

    function RuntimeSection({ skills, mcp, sessionId, hideEmpty }) {
      const rows = []
      for (let index = 0; index < skills.length; index += 1) {
        const item = skills[index]
        const menu = menuReady() ? skillMenuTarget(item, sessionId) : null
        rows.push(
          h(
            'div',
            {
              key: 's:' + item.name,
              className: 'tm-row tm-row-click',
              title: rowTitle('/' + item.name, item.turn, item.step),
              onClick: () => {
                void openSkillReference(sessionId, item.name)
              },
              onContextMenu: menu === null ? undefined : (event) => openMenuFor(menu, event),
            },
            h('span', { className: 'tm-glyph tm-glyph-skill' }, h(Icon, { name: 'skill' })),
            h('span', { className: 'tm-name tm-name-mono' }, '/' + item.name),
            h('span', { className: 'tm-meta' }, `×${item.count}`),
            menu === null ? null : h(DotsBtn, { onClick: (event) => openMenuFor(menu, event), onContextMenu: (event) => openMenuFor(menu, event) }),
          ),
        )
      }
      for (let index = 0; index < mcp.length; index += 1) {
        const item = mcp[index]
        const label = `${item.server} · ${item.tool}`
        const menu = menuReady() ? mcpMenuTarget(item) : null
        rows.push(
          h(
            'div',
            {
              key: 'm:' + item.target,
              className: 'tm-row tm-row-click',
              title: rowTitle(label, item.turn, item.step),
              onClick: () => {
                copyMcpToolName(item)
              },
              onContextMenu: menu === null ? undefined : (event) => openMenuFor(menu, event),
            },
            h('span', { className: 'tm-glyph', style: { color: mcpServerColor(item.server) } }, h(Icon, { name: 'mcp' })),
            h('span', { className: 'tm-name tm-name-mono' }, label),
            h('span', { className: 'tm-meta' }, `×${item.count}`),
            menu === null ? null : h(DotsBtn, { onClick: (event) => openMenuFor(menu, event), onContextMenu: (event) => openMenuFor(menu, event) }),
          ),
        )
      }
      const total = skills.length + mcp.length
      if (rows.length === 0 && hideEmpty) return null
      return h(
        React.Fragment,
        null,
        h(SectionHead, { title: 'Skill · MCP', hint: total ? `${skills.length} · ${mcp.length}` : '0' }),
        rows.length === 0
          ? h(Empty, { text: '本会话未加载 Skill，也未调用 MCP 工具' })
          : h(ExpandList, {
              items: rows,
              moreText: `另有 ${rows.length - PREVIEW_LIMIT} 项`,
              renderRow: (row) => row,
            }),
      )
    }

    /* ------------------------------------------------------------------ *
     * 页签主体
     * ------------------------------------------------------------------ */

    /* ------------------------------------------------------------------ *
     * 模块设置（面板内浮层，localStorage 持久化）
     * ------------------------------------------------------------------ */

    const SETTINGS_KEY = 'dsh.process-management.settings.v1'
    /* 改名前的旧键：读不到新键时回落到这里并回写，用户不必重设面板。 */
    const LEGACY_SETTINGS_KEY = 'dsh.task-monitor.settings.v1'
    const SETTINGS_SECTIONS = [
      { key: 'goal', label: '目标进度', hint: '轮次与待办进度' },
      { key: 'plan', label: '计划模式', hint: '计划状态与用户表态' },
      { key: 'artifacts', label: '产出', hint: '本会话产出的文件' },
      { key: 'sources', label: '来源', hint: '本会话引用的文件' },
      { key: 'pages', label: '网页', hint: '本会话访问的网页' },
      { key: 'jobs', label: '后台任务', hint: '命令与子代理任务' },
      { key: 'runtime', label: 'Skill · MCP', hint: '技能与 MCP 工具调用' },
    ]

    function sectionByKey(key) {
      for (let index = 0; index < SETTINGS_SECTIONS.length; index += 1) {
        if (SETTINGS_SECTIONS[index].key === key) return SETTINGS_SECTIONS[index]
      }
      return SETTINGS_SECTIONS[0]
    }

    function defaultSettings() {
      return {
        order: SETTINGS_SECTIONS.map((section) => section.key),
        hidden: [],
        hideEmpty: false,
      }
    }

    function sanitizeSettings(input) {
      const defaults = defaultSettings()
      if (input === null || typeof input !== 'object') return defaults
      const keys = SETTINGS_SECTIONS.map((section) => section.key)
      const order = []
      if (Array.isArray(input.order)) {
        for (let index = 0; index < input.order.length; index += 1) {
          const key = input.order[index]
          if (typeof key === 'string' && keys.indexOf(key) !== -1 && order.indexOf(key) === -1) order.push(key)
        }
      }
      for (let index = 0; index < keys.length; index += 1) {
        if (order.indexOf(keys[index]) === -1) order.push(keys[index])
      }
      const hidden = []
      if (Array.isArray(input.hidden)) {
        for (let index = 0; index < input.hidden.length; index += 1) {
          const key = input.hidden[index]
          if (typeof key === 'string' && keys.indexOf(key) !== -1 && hidden.indexOf(key) === -1) hidden.push(key)
        }
      }
      return { order, hidden, hideEmpty: input.hideEmpty === true }
    }

    function loadSettings() {
      try {
        if (typeof localStorage === 'undefined') return defaultSettings()
        let raw = localStorage.getItem(SETTINGS_KEY)
        if (typeof raw !== 'string' || raw.length === 0) {
          const legacy = localStorage.getItem(LEGACY_SETTINGS_KEY)
          if (typeof legacy !== 'string' || legacy.length === 0) return defaultSettings()
          raw = legacy
          try {
            localStorage.setItem(SETTINGS_KEY, legacy)
            localStorage.removeItem(LEGACY_SETTINGS_KEY)
          } catch {
            // 回写失败不影响本次读取。
          }
        }
        return sanitizeSettings(JSON.parse(raw))
      } catch {
        return defaultSettings()
      }
    }

    function saveSettings(settings) {
      try {
        if (typeof localStorage === 'undefined') return
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
      } catch {
        // 隐私模式等场景下静默降级为本次会话内生效。
      }
    }

    /* ------------------------------------------------------------------ *
     * 面板开关 store（头部按钮、关闭按钮、右侧面板共用）与右栏自动收起
     * ------------------------------------------------------------------ */
    let panelOpen = false
    const panelListeners = new Set()
    function panelSubscribe(listener) {
      panelListeners.add(listener)
      return () => {
        panelListeners.delete(listener)
      }
    }
    function panelSnapshot() {
      return panelOpen
    }
    function setPanelOpen(next) {
      const value = !!next
      if (panelOpen === value) return
      panelOpen = value
      for (const listener of Array.from(panelListeners)) {
        try {
          listener()
        } catch {
          /* ignore */
        }
      }
    }
    function usePanelOpen() {
      return React.useSyncExternalStore(panelSubscribe, panelSnapshot)
    }

    /** 右侧边栏当前是否打开：宿主在打开的面板上挂 data-sidebar-right-open。 */
    function rightSidebarOpen() {
      if (typeof document === 'undefined' || document === null || typeof document.querySelector !== 'function') return false
      try {
        return document.querySelector('[data-sidebar-right-panel][data-sidebar-right-open]') !== null
      } catch {
        return false
      }
    }

    /** 检测右侧边栏打开时自动收起面板；返回清理函数。 */
    function watchRightSidebar() {
      const check = () => {
        if (panelSnapshot() && rightSidebarOpen()) setPanelOpen(false)
      }
      const doc = typeof document === 'undefined' || document === null ? null : document
      const target = doc && doc.body ? doc.body : doc && doc.documentElement ? doc.documentElement : null
      if (target && typeof MutationObserver === 'function') {
        const observer = new MutationObserver(check)
        try {
          observer.observe(target, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['data-sidebar-right-open', 'data-sidebar-right-opening', 'data-sidebar-right-panel'],
          })
        } catch {
          /* 老环境不支持该配置时退回轮询 */
        }
        return () => observer.disconnect()
      }
      if (typeof window !== 'undefined' && window !== null && typeof window.setInterval === 'function') {
        const timer = window.setInterval(check, 500)
        return () => {
          if (typeof window.clearInterval === 'function') window.clearInterval(timer)
        }
      }
      return () => {}
    }

    /** 判断右侧面板的呈现方式：能同时容纳最小正文/面板时贴边推开，极窄时浮层，嵌入对话隐藏。 */
    function panelPresentation(root) {
      try {
        if (!root || typeof root.closest !== 'function') return 'docked'
        const host = root.closest('[data-conversation-content]')
        if (!host) return 'docked'
        if (typeof host.getAttribute === 'function' && host.getAttribute('data-conversation-variant') === 'embedded') return 'embedded'
        const doc = host.ownerDocument || (typeof document !== 'undefined' ? document : null)
        const win = doc && doc.defaultView ? doc.defaultView : (typeof window !== 'undefined' ? window : null)
        const css = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(host) : null
        if (!css || typeof css.getPropertyValue !== 'function') return 'docked'
        const read = (name, fallback) => {
          const value = parseFloat(css.getPropertyValue(name))
          return Number.isFinite(value) ? value : fallback
        }
        const viewport = read('--dsh-conversation-viewport-width', host.clientWidth || 0)
        if (!(viewport > 0)) return 'docked'
        const clearance = read('--dsh-composer-side-clearance', 16)
        const minDocked = PANEL_MIN_CHAT_WIDTH + PANEL_MIN_WIDTH + PANEL_GAP + clearance + PANEL_EDGE_SLACK
        return viewport >= minDocked ? 'docked' : 'overlay'
      } catch {
        return 'docked'
      }
    }

    function sanitizeManualWidth(input) {
      const value = typeof input === 'number' ? input : Number(input)
      if (!Number.isFinite(value)) return null
      const rounded = Math.round(value)
      return Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, rounded))
    }

    function loadManualWidth() {
      try {
        if (typeof localStorage === 'undefined') return null
        const raw = localStorage.getItem(PANEL_WIDTH_KEY)
        if (typeof raw !== 'string' || raw.length === 0) return null
        const parsed = JSON.parse(raw)
        return sanitizeManualWidth(parsed && typeof parsed === 'object' ? parsed.width : parsed)
      } catch {
        return null
      }
    }

    function saveManualWidth(width) {
      try {
        if (typeof localStorage === 'undefined') return
        if (width === null) localStorage.removeItem(PANEL_WIDTH_KEY)
        else localStorage.setItem(PANEL_WIDTH_KEY, JSON.stringify({ width: sanitizeManualWidth(width) }))
      } catch {
        // 隐私模式等场景下静默降级为本次会话内生效。
      }
    }

    /** 当前对话区可容纳的最大面板宽度：既要保留最小正文，也不超过手动宽度上限。 */
    function panelMaxWidth(root) {
      try {
        const host = root && typeof root.closest === 'function' ? root.closest('[data-conversation-content]') : null
        if (!host) return PANEL_MAX_WIDTH
        const doc = host.ownerDocument || (typeof document !== 'undefined' ? document : null)
        const win = doc && doc.defaultView ? doc.defaultView : (typeof window !== 'undefined' ? window : null)
        const css = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(host) : null
        if (!css || typeof css.getPropertyValue !== 'function') return PANEL_MAX_WIDTH
        const read = (name, fallback) => {
          const value = parseFloat(css.getPropertyValue(name))
          return Number.isFinite(value) ? value : fallback
        }
        const viewport = read('--dsh-conversation-viewport-width', host.clientWidth || 0)
        if (!(viewport > 0)) return PANEL_MAX_WIDTH
        const clearance = read('--dsh-composer-side-clearance', PANEL_EDGE_SLACK)
        const available = viewport - PANEL_MIN_CHAT_WIDTH - PANEL_GAP - clearance - PANEL_EDGE_SLACK
        return Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, Math.floor(available)))
      } catch {
        return PANEL_MAX_WIDTH
      }
    }

    function panelCurrentWidth(root, fallback) {
      try {
        if (root && typeof root.getBoundingClientRect === 'function') {
          const rect = root.getBoundingClientRect()
          if (rect && Number.isFinite(rect.width) && rect.width > 0) return rect.width
        }
      } catch {
        /* ignore */
      }
      return fallback
    }

    function Toggle({ checked, onChange, label }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          className: 'tm-switch',
          onClick: onChange,
        },
        h('span', { className: 'tm-switch-thumb' }),
      )
    }

    function SettingsRow({ section, index, count, hidden, onMove, onToggle }) {
      return h(
        'div',
        { className: 'tm-setrow' },
        h('div', { className: 'tm-setlabel' },
          h('span', { className: 'tm-setname' }, section.label),
          h('span', { className: 'tm-sethint' }, section.hint),
        ),
        h('div', { className: 'tm-arrowbox' },
          h('button', {
            type: 'button',
            className: 'tm-arrow',
            title: '上移',
            'aria-label': '上移 ' + section.label,
            disabled: index === 0,
            onClick: () => onMove(index, -1),
          }, h(Icon, { name: 'chevronUp' })),
          h('button', {
            type: 'button',
            className: 'tm-arrow',
            title: '下移',
            'aria-label': '下移 ' + section.label,
            disabled: index === count - 1,
            onClick: () => onMove(index, 1),
          }, h(Icon, { name: 'chevronDown' })),
        ),
        h(Toggle, { checked: !hidden, label: (hidden ? '显示 ' : '隐藏 ') + section.label, onChange: () => onToggle(section.key) }),
      )
    }

    function SettingsPanel({ settings, onChange, onClose }) {
      const move = (index, delta) => {
        const target = index + delta
        if (target < 0 || target >= settings.order.length) return
        const order = settings.order.slice()
        const value = order[index]
        order[index] = order[target]
        order[target] = value
        onChange({ ...settings, order })
      }
      const toggleHidden = (key) => {
        const hidden = settings.hidden.indexOf(key) === -1
          ? settings.hidden.concat(key)
          : settings.hidden.filter((item) => item !== key)
        onChange({ ...settings, hidden })
      }
      return h(
        'div',
        { className: 'tm-settingspanel', role: 'dialog', 'aria-label': '过程管理设置' },
        h('div', { className: 'tm-sethead' },
          h('span', { className: 'tm-settitle' }, '过程管理设置'),
          h('button', { type: 'button', className: 'tm-arrow', title: '关闭设置', 'aria-label': '关闭设置', onClick: onClose }, h(Icon, { name: 'close' })),
        ),
        h('div', { className: 'tm-setgroup' },
          h('div', { className: 'tm-setsub' }, '模块（开关 + 上下移动）'),
          settings.order.map((key, index) => {
            const section = sectionByKey(key)
            return h(SettingsRow, {
              key,
              section,
              index,
              count: settings.order.length,
              hidden: settings.hidden.indexOf(key) !== -1,
              onMove: move,
              onToggle: toggleHidden,
            })
          }),
        ),
        h('div', { className: 'tm-setgroup' },
          h('div', { className: 'tm-setrow' },
            h('div', { className: 'tm-setlabel' },
              h('span', { className: 'tm-setname' }, '内容为空时不显示'),
              h('span', { className: 'tm-sethint' }, '空模块直接隐藏，而不是显示空态'),
            ),
            h(Toggle, { checked: settings.hideEmpty, label: '内容为空时不显示', onChange: () => onChange({ ...settings, hideEmpty: !settings.hideEmpty }) }),
          ),
        ),
        h('div', { className: 'tm-setfooter' },
          h('button', { type: 'button', className: 'tm-setreset', onClick: () => onChange(defaultSettings()) }, '恢复默认'),
          h('span', { className: 'tm-settip' }, '改动即时生效并自动保存'),
        ),
      )
    }

    const EMPTY_VIEW = { cwd: null, artifacts: [], delivered: [], sources: [], pages: [], jobs: [], skills: [], mcp: [], plans: [], lastTodos: null }

    function safeUse(useHook, arg) {
      if (typeof useHook !== 'function') return undefined
      try {
        return useHook(arg)
      } catch {
        return undefined
      }
    }

    function Body(props) {
      const sessionId = props.sessionId
      const useSessions = props.useSessions
      const useProjection = props.useProjection
      const remote = resolveRemote()
      const rootRef = React.useRef(null)
      const [presentation, setPresentation] = React.useState('docked')
      const [manualWidth, setManualWidth] = React.useState(loadManualWidth)
      const [layoutTick, setLayoutTick] = React.useState(0)

      const row = safeUse(useSessions, (state) => state.byId?.[sessionId])
      const goalProjection = safeUse(useProjection, 'goal')
      const plan = safeUse(useProjection, 'plan')
      const todosProjection = safeUse(useProjection, 'todos')
      const view = safeUse(useProjection, KEY)

      const [error, setError] = React.useState(null)
      const run = async (fn) => {
        setError(null)
        try {
          const result = await fn()
          if (result && result.ok === false) {
            const message = result.error && result.error.message ? result.error.message : '操作失败'
            setError(message)
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const data = view || EMPTY_VIEW
      const cwd =
        typeof data.cwd === 'string' && data.cwd.length > 0
          ? data.cwd
          : row && typeof row.cwd === 'string' && row.cwd.length > 0
            ? row.cwd
            : null
      const actions = resolveActions()
      const hasProjection = typeof useProjection === 'function'

      const [settings, setSettings] = React.useState(loadSettings)
      const [settingsOpen, setSettingsOpen] = React.useState(false)
      React.useEffect(() => {
        const root = rootRef.current
        if (!root) return undefined
        const measure = () => {
          setPresentation(panelPresentation(root))
          setLayoutTick((value) => value + 1)
        }
        measure()
        const host = typeof root.closest === 'function' ? root.closest('[data-conversation-content]') : null
        const win = typeof window !== 'undefined' ? window : null
        let observer = null
        if (host && typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(measure)
          try {
            observer.observe(host)
          } catch {
            /* ignore */
          }
          return () => {
            try {
              observer.disconnect()
            } catch {
              /* ignore */
            }
          }
        }
        if (host && win && typeof win.addEventListener === 'function') {
          win.addEventListener('resize', measure)
          return () => win.removeEventListener('resize', measure)
        }
        return undefined
      }, [])
      const updateSettings = (next) => {
        setSettings(next)
        saveSettings(next)
      }
      const open = usePanelOpen()
      const maxWidth = rootRef.current ? panelMaxWidth(rootRef.current) : PANEL_MAX_WIDTH
      const effectiveManualWidth =
        manualWidth === null ? null : Math.max(PANEL_MIN_WIDTH, Math.min(maxWidth, manualWidth))
      React.useEffect(() => {
        const root = rootRef.current
        if (!root || typeof root.closest !== 'function') return undefined
        const host = root.closest('[data-conversation-content]')
        if (!host || !host.style || typeof host.style.setProperty !== 'function') return undefined
        if (open && presentation === 'docked' && effectiveManualWidth !== null) {
          host.style.setProperty('--tm-dock-width', effectiveManualWidth + 'px')
        } else if (typeof host.style.removeProperty === 'function') {
          host.style.removeProperty('--tm-dock-width')
        }
        return () => {
          if (typeof host.style.removeProperty === 'function') host.style.removeProperty('--tm-dock-width')
        }
      }, [open, presentation, effectiveManualWidth, layoutTick])
      const currentPanelWidth = () => {
        const root = rootRef.current
        const max = root ? panelMaxWidth(root) : PANEL_MAX_WIDTH
        const base = manualWidth !== null ? manualWidth : panelCurrentWidth(root, 348)
        return Math.max(PANEL_MIN_WIDTH, Math.min(max, Math.round(base)))
      }
      const startResize = (event) => {
        if (presentation !== 'docked') return
        if (event && typeof event.preventDefault === 'function') event.preventDefault()
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
        const root = rootRef.current
        if (!root) return
        const host = typeof root.closest === 'function' ? root.closest('[data-conversation-content]') : null
        const doc = (host && host.ownerDocument) || (typeof document !== 'undefined' ? document : null)
        if (!doc || typeof doc.addEventListener !== 'function') return
        const max = panelMaxWidth(root)
        const startX = event && Number.isFinite(event.clientX) ? event.clientX : 0
        const startWidth = currentPanelWidth()
        let latest = startWidth
        const body = doc.body || null
        const previousUserSelect = body && body.style ? body.style.userSelect : ''
        const previousCursor = body && body.style ? body.style.cursor : ''
        if (body && body.style) {
          body.style.userSelect = 'none'
          body.style.cursor = 'col-resize'
        }
        const move = (moveEvent) => {
          const x = moveEvent && Number.isFinite(moveEvent.clientX) ? moveEvent.clientX : startX
          const next = Math.max(PANEL_MIN_WIDTH, Math.min(max, Math.round(startWidth + (startX - x))))
          if (next === latest) return
          latest = next
          setManualWidth(next)
        }
        const finish = () => {
          if (typeof doc.removeEventListener === 'function') {
            doc.removeEventListener('pointermove', move)
            doc.removeEventListener('pointerup', finish)
            doc.removeEventListener('pointercancel', finish)
          }
          if (body && body.style) {
            body.style.userSelect = previousUserSelect
            body.style.cursor = previousCursor
          }
          saveManualWidth(latest)
        }
        doc.addEventListener('pointermove', move)
        doc.addEventListener('pointerup', finish)
        doc.addEventListener('pointercancel', finish)
      }
      const resizeByKey = (event) => {
        if (!event || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
        if (typeof event.preventDefault === 'function') event.preventDefault()
        if (typeof event.stopPropagation === 'function') event.stopPropagation()
        const root = rootRef.current
        const max = root ? panelMaxWidth(root) : PANEL_MAX_WIDTH
        const step = event.shiftKey ? 32 : 16
        const next = Math.max(
          PANEL_MIN_WIDTH,
          Math.min(max, Math.round(currentPanelWidth() + (event.key === 'ArrowLeft' ? step : -step))),
        )
        setManualWidth(next)
        saveManualWidth(next)
      }
      const resetManualWidth = () => {
        setManualWidth(null)
        saveManualWidth(null)
        const root = rootRef.current
        const host = root && typeof root.closest === 'function' ? root.closest('[data-conversation-content]') : null
        if (host && host.style && typeof host.style.removeProperty === 'function') {
          host.style.removeProperty('--tm-dock-width')
        }
      }
      React.useEffect(() => {
        if (!open || presentation !== 'overlay' || settingsOpen) return undefined
        const doc = typeof window === 'undefined' || window === null ? null : window.document
        if (!doc || typeof doc.addEventListener !== 'function') return undefined
        const onPointer = (event) => {
          const root = rootRef.current
          const target = event && event.target
          if (root && target && (target === root || (typeof root.contains === 'function' && root.contains(target)))) return
          if (target && typeof target.closest === 'function' && target.closest('.tm-launcher') !== null) return
          setPanelOpen(false)
        }
        const onKey = (event) => {
          if (event && event.key === 'Escape') setPanelOpen(false)
        }
        doc.addEventListener('pointerdown', onPointer, true)
        doc.addEventListener('keydown', onKey, true)
        return () => {
          doc.removeEventListener('pointerdown', onPointer, true)
          doc.removeEventListener('keydown', onKey, true)
        }
      }, [open, presentation, settingsOpen])
      React.useEffect(() => {
        if (!settingsOpen) return undefined
        const doc = typeof window === 'undefined' || window === null ? null : window.document
        if (!doc || typeof doc.addEventListener !== 'function') return undefined
        const onPointer = (event) => {
          const target = event && event.target
          if (target && typeof target.closest === 'function' && target.closest('[data-tm-settings]') !== null) return
          setSettingsOpen(false)
        }
        const onKey = (event) => {
          if (event && event.key === 'Escape') setSettingsOpen(false)
        }
        doc.addEventListener('pointerdown', onPointer, true)
        doc.addEventListener('keydown', onKey, true)
        return () => {
          doc.removeEventListener('pointerdown', onPointer, true)
          doc.removeEventListener('keydown', onKey, true)
        }
      }, [settingsOpen])
      const sectionRenderers = {
        goal: () =>
          h(GoalSection, {
            projection: goalProjection,
            todos: todosProjection,
            lastTodos: data.lastTodos,
            activity: data.activity,
            hideEmpty: settings.hideEmpty,
          }),
        plan: () =>
          h(PlanSection, {
            plan,
            plans: data.plans || [],
            sessionId,
            run,
            remote,
            actions,
            hideEmpty: settings.hideEmpty,
          }),
        artifacts: () => h(ArtifactsSection, { items: data.artifacts || [], delivered: data.delivered || [], sessionId, actions, cwd, hideEmpty: settings.hideEmpty }),
        sources: () => h(SourcesSection, { items: data.sources || [], sessionId, actions, cwd, hideEmpty: settings.hideEmpty }),
        pages: () => h(PagesSection, { items: data.pages || [], sessionId, actions, hideEmpty: settings.hideEmpty }),
        jobs: () => h(JobsSection, { items: data.jobs || [], sessionId, hideEmpty: settings.hideEmpty }),
        runtime: () => h(RuntimeSection, { skills: data.skills || [], mcp: data.mcp || [], sessionId, hideEmpty: settings.hideEmpty }),
      }
      const sections = settings.order
        .filter((key) => settings.hidden.indexOf(key) === -1)
        .map((key) => sectionRenderers[key]())

      return h(
        'div',
        {
          ref: rootRef,
          className: 'tm-root',
          'data-process-management': '',
          'data-session': row && row.id ? row.id : sessionId,
          'data-tm-mode': presentation,
          role: 'complementary',
          'aria-label': '过程管理',
          hidden: !open || presentation === 'embedded',
        },
        presentation === 'docked'
          ? h('div', {
              className: 'tm-resizer',
              role: 'separator',
              'aria-orientation': 'vertical',
              'aria-label': '调整过程管理面板宽度',
              'aria-valuemin': PANEL_MIN_WIDTH,
              'aria-valuemax': maxWidth,
              'aria-valuenow': effectiveManualWidth !== null ? effectiveManualWidth : currentPanelWidth(),
              title: '拖动调整宽度，双击恢复自适应',
              tabIndex: 0,
              onPointerDown: startResize,
              onDoubleClick: resetManualWidth,
              onKeyDown: resizeByKey,
            })
          : null,
        h('div', { className: 'tm-topbar' },
          h('span', { className: 'tm-topbar-title' }, '过程管理'),
          h('div', { className: 'tm-topbar-actions', 'data-tm-settings': '' },
            h('button', {
              type: 'button',
              className: 'tm-gearbtn',
              title: '过程管理设置',
              'aria-label': '过程管理设置',
              'aria-expanded': settingsOpen ? 'true' : 'false',
              onClick: () => setSettingsOpen((open) => !open),
            }, h(Icon, { name: 'settings' })),
            h('button', {
              type: 'button',
              className: 'tm-closebtn',
              title: '关闭过程管理面板',
              'aria-label': '关闭过程管理面板',
              onClick: () => setPanelOpen(false),
            }, h(Icon, { name: 'close' })),
            settingsOpen
              ? h(SettingsPanel, { settings, onChange: updateSettings, onClose: () => setSettingsOpen(false) })
              : null,
          ),
        ),
        h('div', { className: 'tm-content' },
          error !== null ? h('div', { className: 'tm-error' }, error) : null,
          hasProjection
            ? null
            : h('div', { className: 'tm-notice' }, '当前面板没有拿到 useProjection（投影钩子未注入），七个分区都会是空态。'),
          sections.length === 0
            ? h('div', { className: 'tm-nosections' }, '所有模块都被隐藏了，点顶部齿轮恢复。')
            : sections,
        ),
      )
    }

    /** conversation.hero.frame 的 HOC 层：保留原 children（scrollBody），在右侧追加 session 子槽里的过程管理面板。 */
    function FrameLayer(props) {
      const children = props.children
      const renderSlot = props.renderSlot
      const SessionProvider = props.SessionProvider
      let panel = null
      if (typeof renderSlot === 'function' && typeof SessionProvider === 'function') {
        try {
          panel = h(SessionProvider, { empty: () => null }, renderSlot(PANEL_SLOT, {}))
        } catch {
          panel = null
        }
      }
      return h(React.Fragment, null, children, panel)
    }

    /** 会话头部的开关按钮：切换对话区域右侧的过程管理面板。 */
    function Launcher(props) {
      const open = usePanelOpen()
      return h(
        'button',
        {
          type: 'button',
          className: 'tm-launcher' + (open ? ' tm-launcher-open' : ''),
          title: open ? '关闭过程管理' : '过程管理',
          'aria-label': open ? '关闭过程管理' : '过程管理',
          'aria-pressed': open ? 'true' : 'false',
          onClick: () => setPanelOpen(!panelSnapshot()),
        },
        h(Icon, { name: 'screen' }),
      )
    }

    return {
      inject: ['slots', 'remote'],
      apply(ctx) {
        ensureStyles()
        resolveRemote = () => {
          try {
            return ctx.remote ?? ctx.get('remote') ?? null
          } catch {
            return null
          }
        }

        // remote 命名空间是独立服务（remote.<name>），必须按服务名 inject 才可读。
        ctx.inject(['remote.skills'], (scope) => {
          resolveSkills = () => namespaceFromScope(scope, 'skills')
        })
        ctx.inject(['remote.mcpManager'], (scope) => {
          resolveMcpManager = () => namespaceFromScope(scope, 'mcpManager')
        })
        ctx.inject(['remote.commands'], (scope) => {
          resolveCommands = () => namespaceFromScope(scope, 'commands')
          return () => {
            resolveCommands = () => null
          }
        })
        ctx.inject(['sidebarRight'], (scope) => {
          resolveSidebar = () => {
            try {
              return scope.get('sidebarRight') ?? null
            } catch {
              return null
            }
          }
        })

        // 从面板发起宿主导航（文件/计划/侧栏网页）时先收起面板，让原生右栏完整可见；降级复制时不关。
        resolveActions = () => ({
          openFile: (targetSessionId, path) => {
            const done = openFile(ctx, targetSessionId, path)
            if (done) setPanelOpen(false)
            return done
          },
          openLink: (url) => {
            const done = openUrl(ctx, url)
            if (done) setPanelOpen(false)
            return done
          },
          openPlan: (targetSessionId, callId) => {
            const done = openPlanResource(ctx, targetSessionId, callId)
            if (done) setPanelOpen(false)
            return done
          },
        })

        resolveMenu = () => {
          try {
            return ctx.get('contextMenus') ?? null
          } catch {
            return null
          }
        }

        // 菜单动作图标：注册到宿主的 contextMenu.icon keyed slot，动作上只写 { key }。
        const MENU_ICON_GLYPHS = {
          'process-management.copy': 'copy',
          'process-management.job': 'jobs',
          'process-management.skill': 'skill',
          'process-management.mcp': 'mcp',
          'process-management.restart': 'restart',
          'process-management.probe': 'probe',
        }
        for (const key of Object.keys(MENU_ICON_GLYPHS)) {
          const glyph = MENU_ICON_GLYPHS[key]
          ctx.slots.inject('contextMenu.icon', () =>
            ctx.slots.register({ name: 'contextMenu.icon', key }, () => h(Icon, { name: glyph, size: 14 })),
          )
        }

        // 菜单贡献者：文件行只给产出追加「复制引用」（原生动作由宿主自己的贡献者提供）；
        // 任务 / Skill·MCP 是自定义 target kind，动作全部在这里提供。网页行纯用原生 URL 菜单。
        ctx.inject(['contextMenus'], (scope) => {
          const contributions = [
            {
              id: 'process-management.file',
              target: 'file',
              order: MENU_ORDER,
              resolve: (value) => (value && value.tmRow === 'file' ? menuActionsForFile(value) : []),
            },
            {
              id: 'process-management.job',
              target: 'processManagement.job',
              order: 0,
              resolve: (value) => menuActionsForJob(value),
            },
            {
              id: 'process-management.skill',
              target: 'processManagement.skill',
              order: 0,
              resolve: (value) => menuActionsForSkill(value),
            },
            {
              id: 'process-management.mcp',
              target: 'processManagement.mcp',
              order: 0,
              resolve: (value) => menuActionsForMcp(value),
            },
          ]
          const menuDisposers = []
          for (const contribution of contributions) menuDisposers.push(scope.contextMenus.register(contribution))
          return () => {
            for (const dispose of menuDisposers) {
              try {
                dispose()
              } catch {
                /* already disposed */
              }
            }
          }
        })

        // 挂在 conversation.hero.frame（root 作用域 HOC 层）：返回原 scrollBody 子内容和右侧面板，
        // 保持 scrollBody 是对话 body 的直接 flex 子项；声明 session 作用域子槽复用 Body，
        // 通过 SessionProvider 继承当前会话绑定，拿到 sessionId/useProjection。
        ctx.slots.inject(FRAME_SLOT, () =>
          ctx.slots.register(
            {
              name: FRAME_SLOT,
              id: PLUGIN + ':frame',
              label: () => '过程管理',
              children: {
                [PANEL_SLOT]: { kind: 'single', scope: 'session' },
              },
            },
            FrameLayer,
          ),
        )
        ctx.slots.inject(PANEL_SLOT, () =>
          ctx.slots.register(
            { name: PANEL_SLOT, id: PLUGIN + ':panel', label: () => '过程管理' },
            Body,
          ),
        )

        // 右侧边栏打开时自动收起，把空间让给原生右栏。
        ctx.effect(() => watchRightSidebar(), 'process-management panel auto-collapse')

        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            { name: 'conversation.session.header.utilities', id: PLUGIN + ':launcher', order: 20, label: () => '过程管理' },
            Launcher,
          ),
        )
      },
    }
  },
})
