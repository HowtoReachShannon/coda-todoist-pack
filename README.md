# Coda Pack for Todoist

A [Coda](https://coda.io) pack that gives you full two-way sync with [Todoist](https://todoist.com). Every project, section, task, label, and comment lands in your Coda doc as a sync table, and edits in Coda push straight back to Todoist.

Built with the [Coda Packs SDK](https://coda.io/packs/build/latest/) against the [Todoist REST API v1](https://developer.todoist.com/api/v1/).

## Features

**Sync tables (all two-way editable)**

| Table    | Notes |
|----------|-------|
| Tasks    | Optional filters by project ID or Todoist filter query (`today`, `overdue`, `@work`, etc.). Editable: content, description, priority, labels, due date, due string, completion. |
| Projects | Editable: name, color, favorite, view style. |
| Sections | Editable: name. |
| Labels   | Editable: name, color, favorite. |
| Comments | Pulls comments from every project **and** every task across your workspace, or scope to one via `taskId` / `projectId`. Editable: content. |

**Actions**

- **Tasks** — `CreateTask`, `UpdateTask`, `CompleteTask`, `ReopenTask`, `DeleteTask`
- **Projects** — `CreateProject`, `UpdateProject`, `DeleteProject`
- **Sections** — `CreateSection`, `UpdateSection`, `DeleteSection`
- **Labels** — `CreateLabel`, `UpdateLabel`, `DeleteLabel`
- **Comments** — `AddComment`

**Nice touches**

- Extracts URLs from tasks written as `[label](https://…)` into a dedicated `task_link` column, so links in task titles become clickable in Coda.
- Every row includes a `synced_at` timestamp.
- Due dates default to all-day — no phantom times get attached when you edit a task's `due_date`.
- Cursor pagination handled across every endpoint.
- Comments carry a resolved `task_id` / `project_id` even when the API omits it, so you can join them back to the parent row with a lookup.

## Requirements

- Node.js 18 or newer
- A Coda account with the [Coda CLI](https://coda.io/packs/build/latest/tutorials/get-started/cli/) authorized (`npx coda register`)
- A Todoist personal API token — grab it from [Todoist → Settings → Integrations → Developer](https://app.todoist.com/app/settings/integrations/developer)

## Install as your own private pack

```bash
git clone https://github.com/HowtoReachShannon/coda-todoist-pack.git
cd coda-todoist-pack
npm install
```

Register with Coda and create a new pack that this repo will target:

```bash
npx coda register
npx coda create pack.ts
```

Upload the first version:

```bash
npm run upload
```

Then add the pack to your Coda doc, paste your Todoist API token when prompted, and the sync tables appear.

## Development

```bash
npm run check    # type-check with tsc
npm run build    # bundle the pack locally
npm run upload   # upload a new version to your Coda pack
```

The pack is a single file: [`pack.ts`](pack.ts). Schemas are at the top, followed by sync tables, then action formulas.

## License

[MIT](LICENSE)
