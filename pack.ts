import * as coda from "@codahq/packs-sdk";

export const pack = coda.newPack();

// ─── Auth ────────────────────────────────────────────────────────────────────

pack.setUserAuthentication({
  type: coda.AuthenticationType.HeaderBearerToken,
  instructionsUrl: "https://app.todoist.com/app/settings/integrations/developer",
  getConnectionName: async (context) => {
    const response = await context.fetcher.fetch({
      method: "GET",
      url: "https://api.todoist.com/api/v1/user",
    });
    return response.body.full_name ?? response.body.email;
  },
});

pack.addNetworkDomain("api.todoist.com");

// ─── Helpers ─────────────────────────────────────────────────────────────────

const BASE_URL = "https://api.todoist.com/api/v1";

// Todoist API v1 may return { results: [...] } or a plain array.
function extractArray(body: unknown): any[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    if (Array.isArray(obj["results"])) return obj["results"] as any[];
    if (Array.isArray(obj["items"])) return obj["items"] as any[];
  }
  return [];
}

// Normalize a date-ish value to a "YYYY-MM-DD" string, dropping any time
// component. Returns null for empty/cleared values. Used so an edited due
// date is sent to Todoist as an all-day date (no time gets added).
function toDateOnly(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof value === "string") {
    const match = value.match(/^\d{4}-\d{2}-\d{2}/);
    if (match) return match[0];
  }
  return null;
}

// Fetch every record ID from a paginated Todoist list endpoint (e.g.
// "projects" or "tasks"), following next_cursor until the list is exhausted.
async function fetchAllIds(
  context: coda.ExecutionContext,
  endpoint: string,
): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const params: Record<string, string> = {};
    if (cursor) params["cursor"] = cursor;
    const url = coda.withQueryParams(`${BASE_URL}/${endpoint}`, params);
    const response = await context.fetcher.fetch({ method: "GET", url });
    const body = response.body;
    for (const item of extractArray(body)) ids.push(String(item.id));
    cursor = body?.next_cursor ?? body?.nextCursor;
  } while (cursor);
  return ids;
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

const ProjectSchema = coda.makeObjectSchema({
  properties: {
    id:          { type: coda.ValueType.String, description: "Project ID" },
    name:        { type: coda.ValueType.String, description: "Project name", mutable: true },
    color:       {
      type: coda.ValueType.String,
      codaType: coda.ValueHintType.SelectList,
      options: ["berry_red","red","orange","yellow","olive_green","lime_green","green",
                "mint_green","teal","sky_blue","light_blue","blue","grape","violet",
                "lavender","magenta","salmon","charcoal","grey","taupe"],
      mutable: true,
      description: "Color",
    },
    is_favorite: { type: coda.ValueType.Boolean, description: "Is favorite", mutable: true },
    is_inbox_project: { type: coda.ValueType.Boolean, description: "Is inbox" },
    url:         { type: coda.ValueType.String, codaType: coda.ValueHintType.Url, description: "Project URL" },
    view_style:  {
      type: coda.ValueType.String,
      codaType: coda.ValueHintType.SelectList,
      options: ["list", "board"],
      mutable: true,
      description: "View style (list or board)",
    },
    parent_id:   { type: coda.ValueType.String, description: "Parent project ID" },
    order:       { type: coda.ValueType.Number, description: "Project order" },
    synced_at:   { type: coda.ValueType.String, codaType: coda.ValueHintType.DateTime, description: "When this row was last synced from Todoist" },
  },
  displayProperty: "name",
  idProperty: "id",
  featuredProperties: ["name", "color", "is_favorite", "url"],
});

const SectionSchema = coda.makeObjectSchema({
  properties: {
    id:         { type: coda.ValueType.String, description: "Section ID" },
    name:       { type: coda.ValueType.String, description: "Section name", mutable: true },
    project_id: { type: coda.ValueType.String, description: "Parent project ID" },
    order:      { type: coda.ValueType.Number, description: "Section order" },
    synced_at:  { type: coda.ValueType.String, codaType: coda.ValueHintType.DateTime, description: "When this row was last synced from Todoist" },
  },
  displayProperty: "name",
  idProperty: "id",
  featuredProperties: ["name", "project_id"],
});

const LabelSchema = coda.makeObjectSchema({
  properties: {
    id:          { type: coda.ValueType.String, description: "Label ID" },
    name:        { type: coda.ValueType.String, description: "Label name", mutable: true },
    color:       {
      type: coda.ValueType.String,
      codaType: coda.ValueHintType.SelectList,
      options: ["berry_red","red","orange","yellow","olive_green","lime_green","green",
                "mint_green","teal","sky_blue","light_blue","blue","grape","violet",
                "lavender","magenta","salmon","charcoal","grey","taupe"],
      mutable: true,
      description: "Color",
    },
    order:       { type: coda.ValueType.Number, description: "Label order" },
    is_favorite: { type: coda.ValueType.Boolean, description: "Is favorite", mutable: true },
    synced_at:   { type: coda.ValueType.String, codaType: coda.ValueHintType.DateTime, description: "When this row was last synced from Todoist" },
  },
  displayProperty: "name",
  idProperty: "id",
  featuredProperties: ["name", "color", "is_favorite"],
});

const DueSchema = coda.makeObjectSchema({
  properties: {
    date:        { type: coda.ValueType.String, description: "Due date (YYYY-MM-DD)" },
    datetime:    { type: coda.ValueType.String, description: "Due datetime (ISO 8601)" },
    string:      { type: coda.ValueType.String, description: "Human-readable due string" },
    is_recurring: { type: coda.ValueType.Boolean, description: "Is recurring" },
    timezone:    { type: coda.ValueType.String, description: "Timezone" },
  },
  displayProperty: "string",
});

const DeadlineSchema = coda.makeObjectSchema({
  properties: {
    date: { type: coda.ValueType.String, codaType: coda.ValueHintType.Date, description: "Deadline date (YYYY-MM-DD)" },
    lang: { type: coda.ValueType.String, description: "Language" },
  },
  displayProperty: "date",
});

const TaskSchema = coda.makeObjectSchema({
  properties: {
    id:           { type: coda.ValueType.String, description: "Task ID" },
    content:      { type: coda.ValueType.String, description: "Task title / content", mutable: true },
    task_link:    { type: coda.ValueType.String, codaType: coda.ValueHintType.Url, description: "URL extracted from task content (if any)" },
    description:  { type: coda.ValueType.String, description: "Task description", mutable: true },
    project_id:   { type: coda.ValueType.String, description: "Project ID" },
    section_id:   { type: coda.ValueType.String, description: "Section ID" },
    parent_id:    { type: coda.ValueType.String, description: "Parent task ID" },
    priority:     { type: coda.ValueType.Number, description: "Priority (1=normal, 4=urgent)", mutable: true },
    labels: {
      type: coda.ValueType.Array,
      items: {
        type: coda.ValueType.String,
        codaType: coda.ValueHintType.SelectList,
        options: async (context) => {
          const response = await context.fetcher.fetch({
            method: "GET",
            url: `${BASE_URL}/labels`,
          });
          return extractArray(response.body).map((l: any) => l.name);
        },
      },
      mutable: true,
      description: "Label names",
    },
    due:          { ...DueSchema, description: "Due date info (full object)" },
    due_date:     { type: coda.ValueType.String, codaType: coda.ValueHintType.Date, mutable: true, description: "Due date (all-day; editable)" },
    due_string:   { type: coda.ValueType.String, description: "Due date as natural language (e.g. 'every tuesday', 'tomorrow')", mutable: true },
    deadline:     { ...DeadlineSchema, description: "Deadline date" },
    url:          { type: coda.ValueType.String, codaType: coda.ValueHintType.Url, description: "Task URL" },
    is_completed: { type: coda.ValueType.Boolean, description: "Is completed", mutable: true },
    created_at:   { type: coda.ValueType.String, codaType: coda.ValueHintType.DateTime, description: "Created at" },
    creator_id:   { type: coda.ValueType.String, description: "Creator user ID" },
    assignee_id:  { type: coda.ValueType.String, description: "Assignee user ID" },
    comment_count: { type: coda.ValueType.Number, description: "Number of comments" },
    order:        { type: coda.ValueType.Number, description: "Task order" },
    synced_at:    { type: coda.ValueType.String, codaType: coda.ValueHintType.DateTime, description: "When this row was last synced from Todoist" },
  },
  displayProperty: "content",
  idProperty: "id",
  featuredProperties: ["content", "task_link", "project_id", "due_date", "due_string", "deadline", "priority", "is_completed", "labels"],
});

const AttachmentSchema = coda.makeObjectSchema({
  properties: {
    file_name:     { type: coda.ValueType.String, description: "Attachment file name" },
    file_type:     { type: coda.ValueType.String, description: "Attachment MIME type" },
    file_url:      { type: coda.ValueType.String, codaType: coda.ValueHintType.Url, description: "Attachment URL" },
    resource_type: { type: coda.ValueType.String, description: "Resource type (e.g. file, image)" },
  },
  displayProperty: "file_name",
});

const CommentSchema = coda.makeObjectSchema({
  properties: {
    id:         { type: coda.ValueType.String, description: "Comment ID" },
    content:    { type: coda.ValueType.String, description: "Comment text", mutable: true },
    task_id:    { type: coda.ValueType.String, description: "Task ID this comment belongs to" },
    project_id: { type: coda.ValueType.String, description: "Project ID this comment belongs to" },
    posted_at:  { type: coda.ValueType.String, codaType: coda.ValueHintType.DateTime, description: "When the comment was posted" },
    attachment: { ...AttachmentSchema, description: "File attachment, if any" },
    synced_at:  { type: coda.ValueType.String, codaType: coda.ValueHintType.DateTime, description: "When this row was last synced from Todoist" },
  },
  displayProperty: "content",
  idProperty: "id",
  featuredProperties: ["content", "task_id", "posted_at", "attachment"],
});

// ─── Sync Tables ─────────────────────────────────────────────────────────────

pack.addSyncTable({
  name: "Tasks",
  description: "Sync all active (and optionally completed) tasks from Todoist.",
  identityName: "Task",
  schema: TaskSchema,
  formula: {
    name: "SyncTasks",
    description: "Fetches tasks from Todoist.",
    parameters: [
      coda.makeParameter({
        type: coda.ParameterType.String,
        name: "projectId",
        description: "Filter tasks to a specific project ID (optional).",
        optional: true,
      }),
      coda.makeParameter({
        type: coda.ParameterType.String,
        name: "filter",
        description: 'Todoist filter query, e.g. "today", "overdue", "@label" (optional).',
        optional: true,
      }),
    ],
    execute: async ([projectId, filter], context) => {
      const params: Record<string, string> = {};
      if (projectId) params["project_id"] = projectId;
      if (filter) params["filter"] = filter;

      // Resume from cursor if paginating
      const cursor = context.sync.continuation?.cursor as string | undefined;
      if (cursor) params["cursor"] = cursor;

      const url = coda.withQueryParams(`${BASE_URL}/tasks`, params);
      const response = await context.fetcher.fetch({ method: "GET", url });
      const body = response.body;
      const syncedAt = new Date().toISOString();
      const URL_REGEX = /https?:\/\/[^\s\])"]+/i;
      const items = extractArray(body).map((task: any) => {
        // Extract URL and clean label from Todoist's [label](url) markdown format
        const trimmed = task.content?.trim() ?? "";
        const mdMatch = trimmed.match(/^\[(.+)\]\((https?:\/\/[^)]+)\)\s*$/s);
        const plainMatch = trimmed.match(URL_REGEX);
        const task_link = mdMatch?.[2] ?? plainMatch?.[0] ?? null;
        // Show just the label text if the entire content is a markdown link, otherwise show as-is
        const content = mdMatch ? mdMatch[1].trim() : task.content;
        return {
          ...task,
          content,
          url:        task.url ?? `https://app.todoist.com/app/task/${task.id}`,
          task_link,
          due_date:   task.due?.date   ?? null,
          due_string: task.due?.string ?? null,
          synced_at:  syncedAt,
        };
      });

      // If Todoist returned a next_cursor, tell Coda to fetch the next page
      const nextCursor = body?.next_cursor ?? body?.nextCursor;
      const continuation = nextCursor ? { cursor: nextCursor } : undefined;

      return { result: items, continuation };
    },
    executeUpdate: async (params, updates, context) => {
      const results: any[] = [];
      for (const update of updates) {
        const taskId = update.previousValue?.id as string;
        if (!taskId) continue;

        const body: Record<string, unknown> = {};
        const newVal = update.newValue;

        if (newVal.content)                      body["content"]     = newVal.content;
        if (newVal.description !== undefined)    body["description"] = newVal.description;
        if (newVal.priority)                     body["priority"]    = newVal.priority;
        if (Array.isArray(newVal.labels))        body["labels"]      = newVal.labels;

        // ── Due date / due string ──
        // due_string (natural language, e.g. "every monday") wins if it changed.
        // Otherwise an edited due_date is sent date-only so the task stays
        // all-day — Todoist only attaches a time when due_datetime is set.
        const prevDueString = update.previousValue?.due_string;
        const prevDueDate   = toDateOnly(update.previousValue?.due_date);
        const newDueDate    = toDateOnly(newVal.due_date);
        const dueStringChanged =
          newVal.due_string !== undefined && newVal.due_string !== prevDueString;
        const dueDateChanged =
          newVal.due_date !== undefined && newDueDate !== prevDueDate;

        if (dueStringChanged) {
          body["due_string"] = newVal.due_string || "no date";
        } else if (dueDateChanged) {
          if (newDueDate) {
            body["due_date"] = newDueDate;   // all-day date, no time added
          } else {
            body["due_string"] = "no date";  // due date cleared entirely
          }
        }

        // Handle is_completed toggle
        if (newVal.is_completed !== undefined && newVal.is_completed !== update.previousValue?.is_completed) {
          const endpoint = newVal.is_completed ? "close" : "reopen";
          await context.fetcher.fetch({
            method: "POST",
            url: `${BASE_URL}/tasks/${taskId}/${endpoint}`,
          });
        }

        if (Object.keys(body).length > 0) {
          await context.fetcher.fetch({
            method: "POST",
            url: `${BASE_URL}/tasks/${taskId}`,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
        }

        results.push({ ...update.newValue });
      }
      return { result: results };
    },
  },
});

pack.addSyncTable({
  name: "Projects",
  description: "Sync all projects from Todoist.",
  identityName: "Project",
  schema: ProjectSchema,
  formula: {
    name: "SyncProjects",
    description: "Fetches all projects from Todoist.",
    parameters: [],
    execute: async ([], context) => {
      const params: Record<string, string> = {};
      const cursor = context.sync.continuation?.cursor as string | undefined;
      if (cursor) params["cursor"] = cursor;

      const url = coda.withQueryParams(`${BASE_URL}/projects`, params);
      const response = await context.fetcher.fetch({ method: "GET", url });
      const body = response.body;
      const syncedAt = new Date().toISOString();
      const items = extractArray(body).map((r: any) => ({
        ...r,
        url:       r.url ?? `https://app.todoist.com/app/project/${r.id}`,
        synced_at: syncedAt,
      }));

      const nextCursor = body?.next_cursor ?? body?.nextCursor;
      const continuation = nextCursor ? { cursor: nextCursor } : undefined;

      return { result: items, continuation };
    },
    executeUpdate: async (params, updates, context) => {
      const results: any[] = [];
      for (const update of updates) {
        const projectId = update.previousValue?.id as string;
        if (!projectId) continue;

        const body: Record<string, unknown> = {};
        const newVal = update.newValue;
        if (newVal.name !== undefined)        body["name"]        = newVal.name;
        if (newVal.color !== undefined)       body["color"]       = newVal.color;
        if (newVal.is_favorite !== undefined) body["is_favorite"] = newVal.is_favorite;
        if (newVal.view_style !== undefined)  body["view_style"]  = newVal.view_style;

        if (Object.keys(body).length > 0) {
          await context.fetcher.fetch({
            method: "POST",
            url: `${BASE_URL}/projects/${projectId}`,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
        }
        results.push({ ...update.newValue });
      }
      return { result: results };
    },
  },
});

pack.addSyncTable({
  name: "Sections",
  description: "Sync all sections from Todoist.",
  identityName: "Section",
  schema: SectionSchema,
  formula: {
    name: "SyncSections",
    description: "Fetches all sections from Todoist.",
    parameters: [
      coda.makeParameter({
        type: coda.ParameterType.String,
        name: "projectId",
        description: "Filter sections to a specific project ID (optional).",
        optional: true,
      }),
    ],
    execute: async ([projectId], context) => {
      const params: Record<string, string> = {};
      if (projectId) params["project_id"] = projectId;

      const cursor = context.sync.continuation?.cursor as string | undefined;
      if (cursor) params["cursor"] = cursor;

      const url = coda.withQueryParams(`${BASE_URL}/sections`, params);
      const response = await context.fetcher.fetch({ method: "GET", url });
      const body = response.body;
      const syncedAt = new Date().toISOString();
      const items = extractArray(body).map((r: any) => ({ ...r, synced_at: syncedAt }));

      const nextCursor = body?.next_cursor ?? body?.nextCursor;
      const continuation = nextCursor ? { cursor: nextCursor } : undefined;

      return { result: items, continuation };
    },
    executeUpdate: async (params, updates, context) => {
      const results: any[] = [];
      for (const update of updates) {
        const sectionId = update.previousValue?.id as string;
        if (!sectionId || !update.newValue.name) continue;
        await context.fetcher.fetch({
          method: "POST",
          url: `${BASE_URL}/sections/${sectionId}`,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: update.newValue.name }),
        });
        results.push({ ...update.newValue });
      }
      return { result: results };
    },
  },
});

pack.addSyncTable({
  name: "Labels",
  description: "Sync all personal labels from Todoist.",
  identityName: "Label",
  schema: LabelSchema,
  formula: {
    name: "SyncLabels",
    description: "Fetches all personal labels from Todoist.",
    parameters: [],
    execute: async ([], context) => {
      const params: Record<string, string> = {};
      const cursor = context.sync.continuation?.cursor as string | undefined;
      if (cursor) params["cursor"] = cursor;

      const url = coda.withQueryParams(`${BASE_URL}/labels`, params);
      const response = await context.fetcher.fetch({ method: "GET", url });
      const body = response.body;
      const syncedAt = new Date().toISOString();
      const items = extractArray(response.body).map((r: any) => ({ ...r, synced_at: syncedAt }));

      const nextCursor = body?.next_cursor ?? body?.nextCursor;
      const continuation = nextCursor ? { cursor: nextCursor } : undefined;

      return { result: items, continuation };
    },
    executeUpdate: async (params, updates, context) => {
      const results: any[] = [];
      for (const update of updates) {
        const labelId = update.previousValue?.id as string;
        if (!labelId) continue;

        const body: Record<string, unknown> = {};
        const newVal = update.newValue;
        if (newVal.name !== undefined)        body["name"]        = newVal.name;
        if (newVal.color !== undefined)       body["color"]       = newVal.color;
        if (newVal.is_favorite !== undefined) body["is_favorite"] = newVal.is_favorite;

        if (Object.keys(body).length > 0) {
          await context.fetcher.fetch({
            method: "POST",
            url: `${BASE_URL}/labels/${labelId}`,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
        }
        results.push({ ...update.newValue });
      }
      return { result: results };
    },
  },
});

pack.addSyncTable({
  name: "Comments",
  description: "Sync comments from Todoist. By default pulls all comments across every project and every task. Optionally scope to a single task or project.",
  identityName: "Comment",
  schema: CommentSchema,
  formula: {
    name: "SyncComments",
    description: "Fetches comments from Todoist across all projects and tasks, or scoped to one task/project.",
    parameters: [
      coda.makeParameter({
        type: coda.ParameterType.String,
        name: "taskId",
        description: "Optional. Scope to comments on this task only.",
        optional: true,
      }),
      coda.makeParameter({
        type: coda.ParameterType.String,
        name: "projectId",
        description: "Optional. Scope to comments on this project only. Leave both blank to sync every comment.",
        optional: true,
      }),
    ],
    execute: async ([taskId, projectId], context) => {
      const syncedAt = new Date().toISOString();

      // ── Scoped mode: a single task or project was specified ──
      if (taskId || projectId) {
        const params: Record<string, string> = {};
        if (taskId) params["task_id"] = taskId;
        else if (projectId) params["project_id"] = projectId;

        const cursor = context.sync.continuation?.cursor as string | undefined;
        if (cursor) params["cursor"] = cursor;

        const url = coda.withQueryParams(`${BASE_URL}/comments`, params);
        const response = await context.fetcher.fetch({ method: "GET", url });
        const body = response.body;
        // Stamp the task/project we queried for — the API doesn't always echo
        // it back (and uses "item_id" for the task in some responses).
        const items = extractArray(body).map((r: any) => ({
          ...r,
          task_id:    taskId    ?? r.task_id    ?? r.item_id ?? null,
          project_id: projectId ?? r.project_id ?? null,
          synced_at:  syncedAt,
        }));

        const nextCursor = body?.next_cursor ?? body?.nextCursor;
        const continuation = nextCursor ? { cursor: nextCursor } : undefined;
        return { result: items, continuation };
      }

      // ── All-comments mode: walk every project, then every task ──
      // Continuation tracks the current phase ("project" or "task"), the
      // queue of IDs still to process, and the pagination cursor within
      // the current ID. Comments are fetched one ID per execute call.
      const cont = context.sync.continuation as
        | { phase?: string; remainingJson?: string; cursor?: string }
        | undefined;

      let phase: "project" | "task";
      let remaining: string[];

      if (cont?.phase) {
        phase = cont.phase as "project" | "task";
        remaining = cont.remainingJson ? JSON.parse(cont.remainingJson as string) : [];
      } else {
        // First call — start with every project ID.
        phase = "project";
        remaining = await fetchAllIds(context, "projects");
        // No projects at all? Jump straight to tasks.
        if (remaining.length === 0) {
          phase = "task";
          remaining = await fetchAllIds(context, "tasks");
        }
      }

      // Nothing left anywhere — sync is complete.
      if (remaining.length === 0) {
        return { result: [] };
      }

      // Process one project/task per execute call.
      const currentId = remaining[0];
      const params: Record<string, string> =
        phase === "task" ? { task_id: currentId } : { project_id: currentId };
      if (cont?.cursor) params["cursor"] = cont.cursor as string;

      const url = coda.withQueryParams(`${BASE_URL}/comments`, params);
      const response = await context.fetcher.fetch({ method: "GET", url });
      const body = response.body;
      // We know exactly which project/task these comments belong to — it's the
      // ID we queried with — so stamp it on every row. Todoist's API doesn't
      // reliably echo task_id/project_id (it may use "item_id" for the task).
      const items = extractArray(body).map((r: any) => ({
        ...r,
        task_id:
          phase === "task" ? currentId : (r.task_id ?? r.item_id ?? null),
        project_id:
          phase === "project" ? currentId : (r.project_id ?? null),
        synced_at: syncedAt,
      }));

      const nextCursor = body?.next_cursor ?? body?.nextCursor;
      let continuation:
        | { phase: string; remainingJson: string; cursor?: string }
        | undefined;

      if (nextCursor) {
        // More comments left for this same project/task.
        continuation = {
          phase,
          remainingJson: JSON.stringify(remaining),
          cursor: nextCursor,
        };
      } else {
        const rest = remaining.slice(1);
        if (rest.length > 0) {
          // Advance to the next ID within the current phase.
          continuation = { phase, remainingJson: JSON.stringify(rest) };
        } else if (phase === "project") {
          // Finished every project — move on to task comments.
          const taskIds = await fetchAllIds(context, "tasks");
          continuation =
            taskIds.length > 0
              ? { phase: "task", remainingJson: JSON.stringify(taskIds) }
              : undefined;
        } else {
          // Finished every task too — sync is complete.
          continuation = undefined;
        }
      }

      return { result: items, continuation };
    },
    executeUpdate: async (params, updates, context) => {
      const results: any[] = [];
      for (const update of updates) {
        const commentId = update.previousValue?.id as string;
        if (!commentId || update.newValue.content === undefined) continue;
        await context.fetcher.fetch({
          method: "POST",
          url: `${BASE_URL}/comments/${commentId}`,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: update.newValue.content }),
        });
        results.push({ ...update.newValue });
      }
      return { result: results };
    },
  },
});

// ─── Actions (two-way sync: push changes back to Todoist) ────────────────────

// ── Tasks ──

pack.addFormula({
  name: "CreateTask",
  description: "Create a new task in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "content", description: "Task title." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "description", description: "Task description.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "projectId", description: "Project ID.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "sectionId", description: "Section ID.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "due", description: 'Due date string, e.g. "tomorrow", "2024-06-01".', optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "priority", description: "Priority: 1 (normal) to 4 (urgent).", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.StringArray, name: "labels", description: "Label names to attach.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "assigneeId", description: "Assignee user ID.", optional: true }),
  ],
  resultType: coda.ValueType.String,
  execute: async ([content, description, projectId, sectionId, due, priority, labels, assigneeId], context) => {
    const body: Record<string, unknown> = { content };
    if (description) body["description"] = description;
    if (projectId)   body["project_id"]  = projectId;
    if (sectionId)   body["section_id"]  = sectionId;
    if (due)         body["due_string"]  = due;
    if (priority)    body["priority"]    = priority;
    if (labels)      body["labels"]      = labels;
    if (assigneeId)  body["assignee_id"] = assigneeId;

    const response = await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/tasks`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.body.id;
  },
});

pack.addFormula({
  name: "UpdateTask",
  description: "Update an existing task in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "taskId", description: "Task ID to update." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "content", description: "New task title.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "description", description: "New description.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "due", description: 'New due date string, e.g. "next Monday".', optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "priority", description: "New priority (1–4).", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.StringArray, name: "labels", description: "New set of label names (replaces existing).", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "assigneeId", description: "New assignee user ID.", optional: true }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([taskId, content, description, due, priority, labels, assigneeId], context) => {
    const body: Record<string, unknown> = {};
    if (content)    body["content"]      = content;
    if (description) body["description"] = description;
    if (due)        body["due_string"]   = due;
    if (priority)   body["priority"]     = priority;
    if (labels)     body["labels"]       = labels;
    if (assigneeId) body["assignee_id"]  = assigneeId;

    await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/tasks/${taskId}`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return true;
  },
});

pack.addFormula({
  name: "CompleteTask",
  description: "Mark a task as completed in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "taskId", description: "Task ID to complete." }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([taskId], context) => {
    await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/tasks/${taskId}/close`,
    });
    return true;
  },
});

pack.addFormula({
  name: "ReopenTask",
  description: "Reopen a completed task in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "taskId", description: "Task ID to reopen." }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([taskId], context) => {
    await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/tasks/${taskId}/reopen`,
    });
    return true;
  },
});

pack.addFormula({
  name: "DeleteTask",
  description: "Permanently delete a task in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "taskId", description: "Task ID to delete." }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([taskId], context) => {
    await context.fetcher.fetch({
      method: "DELETE",
      url: `${BASE_URL}/tasks/${taskId}`,
    });
    return true;
  },
});

// ── Projects ──

pack.addFormula({
  name: "CreateProject",
  description: "Create a new project in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "name", description: "Project name." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "color", description: 'Color name, e.g. "red", "blue".', optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "parentId", description: "Parent project ID for sub-projects.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Boolean, name: "isFavorite", description: "Mark as favorite.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "viewStyle", description: '"list" or "board".', optional: true }),
  ],
  resultType: coda.ValueType.String,
  execute: async ([name, color, parentId, isFavorite, viewStyle], context) => {
    const body: Record<string, unknown> = { name };
    if (color)      body["color"]       = color;
    if (parentId)   body["parent_id"]   = parentId;
    if (isFavorite !== undefined) body["is_favorite"] = isFavorite;
    if (viewStyle)  body["view_style"]  = viewStyle;

    const response = await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/projects`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.body.id;
  },
});

pack.addFormula({
  name: "UpdateProject",
  description: "Update an existing project in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "projectId", description: "Project ID to update." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "name", description: "New project name.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "color", description: "New color.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Boolean, name: "isFavorite", description: "Mark/unmark as favorite.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "viewStyle", description: '"list" or "board".', optional: true }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([projectId, name, color, isFavorite, viewStyle], context) => {
    const body: Record<string, unknown> = {};
    if (name)       body["name"]        = name;
    if (color)      body["color"]       = color;
    if (isFavorite !== undefined) body["is_favorite"] = isFavorite;
    if (viewStyle)  body["view_style"]  = viewStyle;

    await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/projects/${projectId}`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return true;
  },
});

pack.addFormula({
  name: "DeleteProject",
  description: "Permanently delete a project and all its tasks in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "projectId", description: "Project ID to delete." }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([projectId], context) => {
    await context.fetcher.fetch({
      method: "DELETE",
      url: `${BASE_URL}/projects/${projectId}`,
    });
    return true;
  },
});

// ── Sections ──

pack.addFormula({
  name: "CreateSection",
  description: "Create a new section within a project in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "projectId", description: "Project ID." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "name", description: "Section name." }),
    coda.makeParameter({ type: coda.ParameterType.Number, name: "order", description: "Section order.", optional: true }),
  ],
  resultType: coda.ValueType.String,
  execute: async ([projectId, name, order], context) => {
    const body: Record<string, unknown> = { project_id: projectId, name };
    if (order !== undefined) body["order"] = order;

    const response = await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/sections`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.body.id;
  },
});

pack.addFormula({
  name: "UpdateSection",
  description: "Rename an existing section in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "sectionId", description: "Section ID." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "name", description: "New section name." }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([sectionId, name], context) => {
    await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/sections/${sectionId}`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    return true;
  },
});

pack.addFormula({
  name: "DeleteSection",
  description: "Delete a section (and move its tasks to unsectioned) in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "sectionId", description: "Section ID." }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([sectionId], context) => {
    await context.fetcher.fetch({
      method: "DELETE",
      url: `${BASE_URL}/sections/${sectionId}`,
    });
    return true;
  },
});

// ── Labels ──

pack.addFormula({
  name: "CreateLabel",
  description: "Create a personal label in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "name", description: "Label name." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "color", description: "Color name.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Boolean, name: "isFavorite", description: "Mark as favorite.", optional: true }),
  ],
  resultType: coda.ValueType.String,
  execute: async ([name, color, isFavorite], context) => {
    const body: Record<string, unknown> = { name };
    if (color)      body["color"]       = color;
    if (isFavorite !== undefined) body["is_favorite"] = isFavorite;

    const response = await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/labels`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.body.id;
  },
});

pack.addFormula({
  name: "UpdateLabel",
  description: "Update a personal label in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "labelId", description: "Label ID." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "name", description: "New name.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "color", description: "New color.", optional: true }),
    coda.makeParameter({ type: coda.ParameterType.Boolean, name: "isFavorite", description: "Mark/unmark as favorite.", optional: true }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([labelId, name, color, isFavorite], context) => {
    const body: Record<string, unknown> = {};
    if (name)  body["name"]  = name;
    if (color) body["color"] = color;
    if (isFavorite !== undefined) body["is_favorite"] = isFavorite;

    await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/labels/${labelId}`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return true;
  },
});

pack.addFormula({
  name: "DeleteLabel",
  description: "Delete a personal label in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "labelId", description: "Label ID." }),
  ],
  resultType: coda.ValueType.Boolean,
  execute: async ([labelId], context) => {
    await context.fetcher.fetch({
      method: "DELETE",
      url: `${BASE_URL}/labels/${labelId}`,
    });
    return true;
  },
});

// ── Comments ──

pack.addFormula({
  name: "AddComment",
  description: "Add a comment to a task in Todoist.",
  isAction: true,
  parameters: [
    coda.makeParameter({ type: coda.ParameterType.String, name: "taskId", description: "Task ID." }),
    coda.makeParameter({ type: coda.ParameterType.String, name: "content", description: "Comment text." }),
  ],
  resultType: coda.ValueType.String,
  execute: async ([taskId, content], context) => {
    const response = await context.fetcher.fetch({
      method: "POST",
      url: `${BASE_URL}/comments`,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task_id: taskId, content }),
    });
    return response.body.id;
  },
});
