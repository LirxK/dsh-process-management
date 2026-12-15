One DSH run, visible from start to finish.

DeepSeek Harness scatters a run across the screen: the goal sits above the composer, todos float in the transcript, artifacts hang at the end of each turn, background jobs stack up in the header. **Process Management** opens a collapsible panel on the right side of the conversation area, aligned with its top and bottom edges, that gathers them: goal progress, plan mode, artifacts, sources, web pages, background jobs and Skill · MCP in a single view.

![The Process Management panel: goal progress and plan mode on the left, panel settings on the right](preview.png)

### The problem it solves

A session is really a process: a goal, then a plan, then files produced, sources referenced, pages opened, commands run, background jobs launched. That trail is spread across the composer, the transcript, turn tails and the header, and the longer the session, the harder it is to retrace — answering "how far did this run get?" means scrolling everywhere. Process Management lays the same information out in the order you actually read it: where the run is, where it is heading, and what it produced.

### Why it is worth installing

- **Fewer window switches.** Goal, progress, artifacts and sources share one panel, and the status × type badges let you scan what a run delivered — including files that were deleted.
- **Nothing new to learn.** Files, plan previews, pages and job details all open through DSH's own channels, and the "⋯" and context menus are the host's own; your existing click habits still apply.
- **Built to fit.** Looks the same on desktop and web and follows the host theme in light and dark. The panel sits on the right side of the conversation area, aligned top to bottom: the host reserves room so the transcript and composer shift left and nothing is covered. As space gets tight the panel narrows between 300px and 348px while continuing to push the conversation aside (keeping at least 360px for the chat body); while docked you can also drag its left edge to resize between 300px and 480px (bounded by the current conversation area, double-click to restore the adaptive width), and only below about 732px does clicking the header icon open an overlay above the composer instead (click outside or press Esc to dismiss); embedded mode hides the panel, it never takes over or changes the sidebars, and it gets out of the way when the right sidebar opens or when you open a file, a plan or a sidebar page.

### What's inside

- **Goal progress**: round count, last update and a todo progress card; when the list lags behind, it says "unconfirmed" and why instead of pretending the run is still going.
- **Plan mode**: plan state, review outcome and full plan history, with native plan preview one click away.
- **Artifacts**: delivered / added / changed / temporary, across 15 file types; deleted files keep their slot and say so, and clicking copies the path instead.
- **Sources & web pages**: referenced files with their parent folder and reference count; pages sorted by domain and visits, opening natively.
- **Background jobs**: command, duration, exit code and jobId, expandable and copyable.
- **Skill · MCP**: one click opens a skill's `SKILL.md`; one click copies `mcp__server__tool`, with restart and probe in the menu.
- **Panel settings**: seven sections you can toggle and reorder, and empty ones hide themselves.
