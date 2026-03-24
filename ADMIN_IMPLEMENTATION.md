# Django Admin — Implementation Plan for tssr

A ground-up implementation of Django admin-style functionality using the tssr
framework (Bun + React 19 SSR + custom router), SQLite via `bun:sqlite`, and
golang-migrate for schema migrations.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Tech Decisions](#2-tech-decisions)
3. [File Structure](#3-file-structure)
4. [Database Schema](#4-database-schema)
5. [golang-migrate Setup & Migration Files](#5-golang-migrate-setup--migration-files)
6. [Router Changes — Method Override](#6-router-changes--method-override)
7. [SQLite Client Module](#7-sqlite-client-module)
8. [Registry System](#8-registry-system)
9. [Auth System — Sessions & Login](#9-auth-system--sessions--login)
10. [Admin Middleware](#10-admin-middleware)
11. [URL Architecture](#11-url-architecture)
12. [Admin Route Table](#12-admin-route-table)
13. [Form Building System](#13-form-building-system)
14. [Admin Layout Component](#14-admin-layout-component)
15. [Dashboard Page](#15-dashboard-page)
16. [List View (Changelist)](#16-list-view-changelist)
17. [Create / Edit View](#17-create--edit-view)
18. [Delete Confirmation View](#18-delete-confirmation-view)
19. [History / Audit Log View](#19-history--audit-log-view)
20. [Permissions System](#20-permissions-system)
21. [Implementation Phases](#21-implementation-phases)

---

## 1. Architecture Overview

```
Browser ──POST /admin/users──→  router.handle()
                                    │
                                    ▼
                              methodOverride()     ← reads _method hidden input
                                    │
                                    ▼
                              adminMiddleware()    ← reads session cookie, loads user
                                    │
                            ┌───────┴────────┐
                            │               │
                         no session      has session
                            │               │
                       redirect /       permission
                       admin/login       check
                                         │
                                         ▼
                                  admin handler
                                 (list/edit/etc.)
                                         │
                                         ▼
                                   registry.get("users")
                                         │
                                         ▼
                                   ModelAdmin.handle()
                                         │
                                         ▼
                                  React SSR → Response
```

Every admin URL goes through two wrappers:
1. **Method override** — lets HTML forms fake PUT/DELETE via `_method` field
2. **Admin middleware** — loads the session user; redirects to login if missing

---

## 2. Tech Decisions

| Concern | Choice | Reason |
|---|---|---|
| Database | SQLite via `bun:sqlite` | Built into Bun, zero setup, matches request |
| Migrations | golang-migrate | Explicit up/down SQL files, language-agnostic |
| Sessions | DB-backed (`admin_sessions` table) | Simple, auditable, no JWT complexity |
| Password hashing | `Bun.password` (bcrypt) | Built into Bun |
| Method override | Hidden `_method` field | HTML forms only send GET/POST |
| Form validation | Zod schemas | Already used in the framework |
| CSRF | `SameSite=Strict` cookie | Sufficient for same-origin forms |

---

## 3. File Structure

```
src/
├── admin/
│   ├── index.ts              # AdminSite singleton + getRoutes()
│   ├── registry.ts           # ModelAdmin registry map
│   ├── middleware.ts          # Session loading, auth guard
│   ├── method-override.ts    # _method form field → HTTP verb
│   ├── permissions.ts        # has_perm() + permission helpers
│   ├── log.ts                # log_addition / log_change / log_deletion
│   │
│   ├── views/
│   │   ├── login.tsx          # GET /admin/login, POST /admin/login
│   │   ├── dashboard.tsx      # GET /admin
│   │   ├── list.tsx           # GET /admin/:resource
│   │   ├── form.tsx           # GET /admin/:resource/new, GET /admin/:resource/:id/edit
│   │   ├── delete.tsx         # GET /admin/:resource/:id/delete
│   │   └── history.tsx        # GET /admin/:resource/:id/history
│   │
│   ├── components/
│   │   ├── admin-layout.tsx   # Sidebar + topbar shell
│   │   ├── field.tsx          # Per-field renderer (text, number, bool, select…)
│   │   ├── form-errors.tsx    # Error summary component
│   │   ├── pagination.tsx     # Reusable pagination bar
│   │   └── breadcrumb.tsx     # Breadcrumb trail
│   │
│   └── models/
│       ├── users.ts           # UserModelAdmin (built-in)
│       └── groups.ts          # GroupModelAdmin (built-in)
│
├── db/
│   ├── client.ts              # bun:sqlite Database singleton
│   └── types.ts               # Row shape interfaces
│
migrations/
│   ├── 000001_admin_schema.up.sql
│   ├── 000001_admin_schema.down.sql
│   ├── 000002_admin_sessions.up.sql
│   └── 000002_admin_sessions.down.sql
```

---

## 4. Database Schema

### 4.1 Admin Users

```sql
-- admin_users
CREATE TABLE admin_users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT    NOT NULL UNIQUE,
    email       TEXT    NOT NULL UNIQUE,
    password    TEXT    NOT NULL,          -- bcrypt hash
    is_active   INTEGER NOT NULL DEFAULT 1,
    is_superuser INTEGER NOT NULL DEFAULT 0,
    first_name  TEXT    NOT NULL DEFAULT '',
    last_name   TEXT    NOT NULL DEFAULT '',
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    last_login  TEXT                                        -- nullable
);

CREATE INDEX idx_admin_users_username ON admin_users (username);
```

### 4.2 Groups & Permissions

```sql
-- admin_groups
CREATE TABLE admin_groups (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT    NOT NULL UNIQUE
);

-- admin_permissions
-- resource = "users" | "groups" | "products" etc.
-- action   = "view" | "add" | "change" | "delete"
CREATE TABLE admin_permissions (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    resource TEXT NOT NULL,
    action   TEXT NOT NULL CHECK (action IN ('view', 'add', 'change', 'delete')),
    UNIQUE (resource, action)
);

-- join tables
CREATE TABLE admin_user_groups (
    user_id  INTEGER NOT NULL REFERENCES admin_users (id)  ON DELETE CASCADE,
    group_id INTEGER NOT NULL REFERENCES admin_groups (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, group_id)
);

CREATE TABLE admin_group_permissions (
    group_id      INTEGER NOT NULL REFERENCES admin_groups (id)      ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES admin_permissions (id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, permission_id)
);

CREATE TABLE admin_user_permissions (
    user_id       INTEGER NOT NULL REFERENCES admin_users (id)       ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES admin_permissions (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, permission_id)
);
```

### 4.3 Sessions

```sql
CREATE TABLE admin_sessions (
    id         TEXT    PRIMARY KEY,            -- random UUID (128-bit hex)
    user_id    INTEGER NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
    expires_at TEXT    NOT NULL,               -- ISO-8601 datetime
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_admin_sessions_user ON admin_sessions (user_id);
CREATE INDEX idx_admin_sessions_exp  ON admin_sessions (expires_at);
```

### 4.4 Audit Log

```sql
-- admin_log — one row per user action
-- action: "add" | "change" | "delete"
CREATE TABLE admin_log (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
    user_id        INTEGER NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
    resource       TEXT    NOT NULL,   -- e.g. "users", "products"
    object_id      TEXT    NOT NULL,   -- PK as text (supports any PK type)
    object_repr    TEXT    NOT NULL,   -- str(obj) at time of action
    action         TEXT    NOT NULL CHECK (action IN ('add', 'change', 'delete')),
    changed_fields TEXT                -- JSON array of changed field names (change only)
);

CREATE INDEX idx_admin_log_resource   ON admin_log (resource, object_id);
CREATE INDEX idx_admin_log_user       ON admin_log (user_id);
CREATE INDEX idx_admin_log_created_at ON admin_log (created_at DESC);
```

---

## 5. golang-migrate Setup & Migration Files

### 5.1 Install golang-migrate

```bash
# macOS
brew install golang-migrate

# Or via Go
go install -tags 'sqlite3' github.com/golang-migrate/migrate/v4/cmd/migrate@latest
```

### 5.2 Migration CLI Usage

```bash
# Create a new migration pair
migrate create -ext sql -dir migrations -seq create_products

# Run all pending migrations
migrate -database "sqlite3://./db.sqlite3" -path migrations up

# Roll back one migration
migrate -database "sqlite3://./db.sqlite3" -path migrations down 1

# Check current version
migrate -database "sqlite3://./db.sqlite3" -path migrations version
```

### 5.3 Migration Files

**`migrations/000001_admin_schema.up.sql`**

```sql
CREATE TABLE admin_users (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    username     TEXT    NOT NULL UNIQUE,
    email        TEXT    NOT NULL UNIQUE,
    password     TEXT    NOT NULL,
    is_active    INTEGER NOT NULL DEFAULT 1,
    is_superuser INTEGER NOT NULL DEFAULT 0,
    first_name   TEXT    NOT NULL DEFAULT '',
    last_name    TEXT    NOT NULL DEFAULT '',
    created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
    last_login   TEXT
);

CREATE INDEX idx_admin_users_username ON admin_users (username);

CREATE TABLE admin_groups (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT    NOT NULL UNIQUE
);

CREATE TABLE admin_permissions (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    resource TEXT NOT NULL,
    action   TEXT NOT NULL CHECK (action IN ('view', 'add', 'change', 'delete')),
    UNIQUE (resource, action)
);

CREATE TABLE admin_user_groups (
    user_id  INTEGER NOT NULL REFERENCES admin_users (id)  ON DELETE CASCADE,
    group_id INTEGER NOT NULL REFERENCES admin_groups (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, group_id)
);

CREATE TABLE admin_group_permissions (
    group_id      INTEGER NOT NULL REFERENCES admin_groups (id)      ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES admin_permissions (id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, permission_id)
);

CREATE TABLE admin_user_permissions (
    user_id       INTEGER NOT NULL REFERENCES admin_users (id)       ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES admin_permissions (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, permission_id)
);

CREATE TABLE admin_log (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
    user_id        INTEGER NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
    resource       TEXT    NOT NULL,
    object_id      TEXT    NOT NULL,
    object_repr    TEXT    NOT NULL,
    action         TEXT    NOT NULL CHECK (action IN ('add', 'change', 'delete')),
    changed_fields TEXT
);

CREATE INDEX idx_admin_log_resource   ON admin_log (resource, object_id);
CREATE INDEX idx_admin_log_user       ON admin_log (user_id);
CREATE INDEX idx_admin_log_created_at ON admin_log (created_at DESC);
```

**`migrations/000001_admin_schema.down.sql`**

```sql
DROP TABLE IF EXISTS admin_log;
DROP TABLE IF EXISTS admin_user_permissions;
DROP TABLE IF EXISTS admin_group_permissions;
DROP TABLE IF EXISTS admin_user_groups;
DROP TABLE IF EXISTS admin_permissions;
DROP TABLE IF EXISTS admin_groups;
DROP TABLE IF EXISTS admin_users;
```

**`migrations/000002_admin_sessions.up.sql`**

```sql
CREATE TABLE admin_sessions (
    id         TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
    expires_at TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_admin_sessions_user ON admin_sessions (user_id);
CREATE INDEX idx_admin_sessions_exp  ON admin_sessions (expires_at);
```

**`migrations/000002_admin_sessions.down.sql`**

```sql
DROP TABLE IF EXISTS admin_sessions;
```

### 5.4 Add migrate scripts to package.json

```json
"scripts": {
  "db:migrate":     "migrate -database 'sqlite3://./db.sqlite3' -path migrations up",
  "db:rollback":    "migrate -database 'sqlite3://./db.sqlite3' -path migrations down 1",
  "db:version":     "migrate -database 'sqlite3://./db.sqlite3' -path migrations version",
  "db:create":      "migrate create -ext sql -dir migrations -seq"
}
```

---

## 6. Router Changes — Method Override

HTML `<form>` only supports `GET` and `POST`. To issue `PUT`/`PATCH`/`DELETE`
from forms, add a `_method` hidden input and teach the router to honour it.

### 6.1 Method Override Helper

**`src/admin/method-override.ts`**

```typescript
import type { Method } from "#/routes/router";

const OVERRIDE_METHODS = new Set<string>(["PUT", "PATCH", "DELETE"]);

/**
 * If the request is a POST containing `_method`, return a synthetic Request
 * with the overridden method. Otherwise return the original request unchanged.
 *
 * Usage in HTML:
 *   <form method="POST" action="/admin/users/1">
 *     <input type="hidden" name="_method" value="DELETE" />
 *   </form>
 */
export async function applyMethodOverride(req: Request): Promise<Request> {
    if (req.method.toUpperCase() !== "POST") return req;

    // Clone so we can read the body and still forward it
    const cloned = req.clone();
    let formData: FormData;
    try {
        formData = await cloned.formData();
    } catch {
        return req;
    }

    const override = formData.get("_method");
    if (typeof override !== "string") return req;
    const upper = override.toUpperCase();
    if (!OVERRIDE_METHODS.has(upper)) return req;

    // Build a new Request with the overridden method
    // Re-attach the original body (already consumed above, so re-encode)
    const newFormData = new FormData();
    for (const [key, value] of formData.entries()) {
        if (key !== "_method") newFormData.append(key, value);
    }
    return new Request(req.url, {
        method: upper as Method,
        headers: req.headers,
        body: newFormData,
    });
}
```

### 6.2 Wire into server.tsx

The method override must happen **before** `router.handle()`:

```typescript
// src/server.tsx
import { applyMethodOverride } from "#/admin/method-override";
import { router } from "./routes";

const port = Number(process.env.PORT ?? 3000);

Bun.serve({
    port,
    routes: {
        "/public/*": (req) => {
            const path = new URL(req.url).pathname.slice(1);
            return new Response(Bun.file(path));
        },
        "/*": async (req) => router.handle(await applyMethodOverride(req)),
    },
});

console.log(`Listening on http://localhost:${port}`);
```

---

## 7. SQLite Client Module

**`src/db/client.ts`**

```typescript
import { Database } from "bun:sqlite";

// Singleton — one connection for the whole process
let _db: Database | null = null;

export function getDb(): Database {
    if (!_db) {
        _db = new Database(process.env.DATABASE_URL ?? "db.sqlite3", {
            strict: true,    // throw on missing bind parameters
            create: true,    // create file if absent
        });
        // Performance pragmas
        _db.run("PRAGMA journal_mode = WAL");
        _db.run("PRAGMA foreign_keys = ON");
        _db.run("PRAGMA synchronous = NORMAL");
    }
    return _db;
}
```

**`src/db/types.ts`**

```typescript
export interface AdminUserRow {
    id: number;
    username: string;
    email: string;
    password: string;
    is_active: number;       // SQLite stores booleans as 0/1
    is_superuser: number;
    first_name: string;
    last_name: string;
    created_at: string;
    last_login: string | null;
}

export interface AdminGroupRow {
    id: number;
    name: string;
}

export interface AdminPermissionRow {
    id: number;
    resource: string;
    action: "view" | "add" | "change" | "delete";
}

export interface AdminSessionRow {
    id: string;
    user_id: number;
    expires_at: string;
    created_at: string;
}

export interface AdminLogRow {
    id: number;
    created_at: string;
    user_id: number;
    resource: string;
    object_id: string;
    object_repr: string;
    action: "add" | "change" | "delete";
    changed_fields: string | null;   // JSON string
}
```

---

## 8. Registry System

The registry maps a resource name (URL slug like `"users"`) to a `ModelAdmin`
instance that knows how to list, create, edit, and delete rows.

**`src/admin/registry.ts`**

```typescript
import type { AdminUserRow } from "#/db/types";

// ─── ModelAdmin contract ──────────────────────────────────────────────────────

export type FieldType =
    | "text"
    | "email"
    | "password"
    | "number"
    | "boolean"
    | "select"
    | "textarea"
    | "datetime";

export type FieldDef = {
    name: string;
    label: string;
    type: FieldType;
    required?: boolean;
    readonly?: boolean;       // shown on form but not submitted
    choices?: { value: string; label: string }[];
};

export type ListColumn = {
    key: string;
    label: string;
    sortable?: boolean;
    render?: (row: Record<string, unknown>) => string;
};

export type ListFilter = {
    key: string;
    label: string;
    choices: { value: string; label: string }[];
};

export interface ModelAdmin {
    /** Singular label for UI headings */
    label: string;
    /** Plural label for list headings */
    labelPlural: string;
    /** Columns shown in the list view */
    listColumns: ListColumn[];
    /** Sidebar filter definitions */
    listFilters?: ListFilter[];
    /** Fields to search with LIKE */
    searchFields?: string[];
    /** Default ORDER BY column */
    defaultOrdering?: string;
    /** Rows per page */
    perPage?: number;

    // ─── CRUD operations (return plain objects / arrays) ─────────────────────

    /** List records with optional search, filters, ordering, page */
    list(opts: {
        search?: string;
        filters?: Record<string, string>;
        orderBy?: string;
        page: number;
        perPage: number;
    }): Promise<{ rows: Record<string, unknown>[]; total: number }>;

    /** Fetch a single record by ID */
    get(id: string): Promise<Record<string, unknown> | null>;

    /** Field definitions for the create/edit form */
    getFields(id?: string): Promise<FieldDef[]>;

    /** Create a record; return the new ID */
    create(data: FormData): Promise<{ id: string; errors?: Record<string, string> }>;

    /** Update a record; return validation errors if any */
    update(id: string, data: FormData): Promise<{ errors?: Record<string, string> }>;

    /** Delete a record */
    delete(id: string): Promise<void>;

    /** Human-readable representation for audit log */
    repr(row: Record<string, unknown>): string;
}

// ─── Registry ─────────────────────────────────────────────────────────────────

const registry = new Map<string, ModelAdmin>();

export function registerModel(resource: string, admin: ModelAdmin): void {
    if (registry.has(resource))
        throw new Error(`Admin resource "${resource}" is already registered`);
    registry.set(resource, admin);
}

export function getModelAdmin(resource: string): ModelAdmin | null {
    return registry.get(resource) ?? null;
}

export function getAllResources(): { resource: string; admin: ModelAdmin }[] {
    return [...registry.entries()].map(([resource, admin]) => ({
        resource,
        admin,
    }));
}
```

### 8.1 Built-in UsersModelAdmin

**`src/admin/models/users.ts`**

```typescript
import { getDb } from "#/db/client";
import type { AdminUserRow } from "#/db/types";
import { registerModel } from "#/admin/registry";
import type { ModelAdmin, FieldDef } from "#/admin/registry";
import { z } from "zod";

const createSchema = z.object({
    username:     z.string().min(1).max(150),
    email:        z.email(),
    password:     z.string().min(8),
    is_superuser: z.coerce.number().int().min(0).max(1).default(0),
    is_active:    z.coerce.number().int().min(0).max(1).default(1),
    first_name:   z.string().default(""),
    last_name:    z.string().default(""),
});

const updateSchema = createSchema.omit({ password: true }).extend({
    password: z.string().min(8).optional().or(z.literal("")),
});

export const usersAdmin: ModelAdmin = {
    label:       "User",
    labelPlural: "Users",

    listColumns: [
        { key: "id",          label: "ID",          sortable: true },
        { key: "username",    label: "Username",     sortable: true },
        { key: "email",       label: "Email",        sortable: true },
        { key: "is_superuser",label: "Superuser?",   render: (r) => r.is_superuser ? "✓" : "—" },
        { key: "is_active",   label: "Active?",      render: (r) => r.is_active   ? "✓" : "—" },
        { key: "last_login",  label: "Last Login",   sortable: true },
    ],

    listFilters: [
        { key: "is_active",    label: "Active",    choices: [{ value: "1", label: "Yes" }, { value: "0", label: "No" }] },
        { key: "is_superuser", label: "Superuser", choices: [{ value: "1", label: "Yes" }, { value: "0", label: "No" }] },
    ],

    searchFields: ["username", "email", "first_name", "last_name"],
    defaultOrdering: "username",
    perPage: 25,

    async list({ search, filters, orderBy, page, perPage }) {
        const db = getDb();
        const conditions: string[] = [];
        const params: unknown[] = [];

        if (search) {
            conditions.push(`(username LIKE ? OR email LIKE ? OR first_name LIKE ? OR last_name LIKE ?)`);
            const like = `%${search}%`;
            params.push(like, like, like, like);
        }
        if (filters) {
            for (const [key, val] of Object.entries(filters)) {
                conditions.push(`${key} = ?`);
                params.push(val);
            }
        }

        const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const order = orderBy ? `ORDER BY ${orderBy}` : "ORDER BY username";
        const offset = (page - 1) * perPage;

        const rows = db
            .query<AdminUserRow, unknown[]>(
                `SELECT * FROM admin_users ${where} ${order} LIMIT ? OFFSET ?`
            )
            .all(...params, perPage, offset);

        const countRow = db
            .query<{ n: number }, unknown[]>(`SELECT COUNT(*) AS n FROM admin_users ${where}`)
            .get(...params);

        return { rows: rows as Record<string, unknown>[], total: countRow?.n ?? 0 };
    },

    async get(id) {
        const db = getDb();
        const row = db
            .query<AdminUserRow, [string]>("SELECT * FROM admin_users WHERE id = ?")
            .get(id);
        return (row as Record<string, unknown>) ?? null;
    },

    async getFields(id) {
        const fields: FieldDef[] = [
            { name: "username",     label: "Username",   type: "text",     required: true },
            { name: "email",        label: "Email",      type: "email",    required: true },
            { name: "first_name",   label: "First Name", type: "text" },
            { name: "last_name",    label: "Last Name",  type: "text" },
            { name: "is_active",    label: "Active",     type: "boolean" },
            { name: "is_superuser", label: "Superuser",  type: "boolean" },
        ];
        // password is always available; label changes based on create vs edit
        fields.splice(2, 0, {
            name:     "password",
            label:    id ? "New Password (leave blank to keep)" : "Password",
            type:     "password",
            required: !id,
        });
        return fields;
    },

    async create(data) {
        const raw = Object.fromEntries(data.entries());
        const parsed = createSchema.safeParse(raw);
        if (!parsed.success) {
            const errors: Record<string, string> = {};
            for (const issue of parsed.error.issues)
                errors[issue.path[0] as string] = issue.message;
            return { id: "", errors };
        }
        const d = parsed.data;
        const hash = await Bun.password.hash(d.password);
        const db = getDb();
        const result = db
            .query<{ id: number }, unknown[]>(
                `INSERT INTO admin_users (username, email, password, is_active, is_superuser, first_name, last_name)
                 VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`
            )
            .get(d.username, d.email, hash, d.is_active, d.is_superuser, d.first_name, d.last_name);
        return { id: String(result?.id ?? "") };
    },

    async update(id, data) {
        const raw = Object.fromEntries(data.entries());
        const parsed = updateSchema.safeParse(raw);
        if (!parsed.success) {
            const errors: Record<string, string> = {};
            for (const issue of parsed.error.issues)
                errors[issue.path[0] as string] = issue.message;
            return { errors };
        }
        const d = parsed.data;
        const db = getDb();

        if (d.password) {
            const hash = await Bun.password.hash(d.password);
            db.run(
                `UPDATE admin_users
                 SET username=?, email=?, password=?, is_active=?, is_superuser=?, first_name=?, last_name=?
                 WHERE id=?`,
                [d.username, d.email, hash, d.is_active, d.is_superuser, d.first_name, d.last_name, id]
            );
        } else {
            db.run(
                `UPDATE admin_users
                 SET username=?, email=?, is_active=?, is_superuser=?, first_name=?, last_name=?
                 WHERE id=?`,
                [d.username, d.email, d.is_active, d.is_superuser, d.first_name, d.last_name, id]
            );
        }
        return {};
    },

    async delete(id) {
        getDb().run("DELETE FROM admin_users WHERE id = ?", [id]);
    },

    repr(row) {
        return String(row.username ?? row.id);
    },
};

registerModel("users", usersAdmin);
```

---

## 9. Auth System — Sessions & Login

**`src/admin/middleware.ts`**

```typescript
import { getDb } from "#/db/client";
import type { AdminUserRow, AdminSessionRow } from "#/db/types";

export interface AdminSession {
    user: AdminUserRow;
}

const SESSION_COOKIE = "admin_sid";
const SESSION_TTL_HOURS = 8;

// ─── Session lookup ───────────────────────────────────────────────────────────

export function getSession(request: Request): AdminSession | null {
    const cookieHeader = request.headers.get("cookie") ?? "";
    const cookies = Object.fromEntries(
        cookieHeader
            .split(";")
            .map((c) => c.trim().split("="))
            .filter((p) => p.length === 2)
            .map(([k, v]) => [k, decodeURIComponent(v ?? "")])
    );

    const sid = cookies[SESSION_COOKIE];
    if (!sid) return null;

    const db = getDb();
    const row = db
        .query<AdminSessionRow & AdminUserRow, [string, string]>(
            `SELECT s.*, u.id AS uid, u.username, u.email, u.password,
                    u.is_active, u.is_superuser, u.first_name, u.last_name,
                    u.created_at, u.last_login
             FROM admin_sessions s
             JOIN admin_users u ON u.id = s.user_id
             WHERE s.id = ? AND s.expires_at > ? AND u.is_active = 1`
        )
        .get(sid, new Date().toISOString());

    if (!row) return null;

    const user: AdminUserRow = {
        id:          row.uid as unknown as number,
        username:    row.username,
        email:       row.email,
        password:    row.password,
        is_active:   row.is_active,
        is_superuser: row.is_superuser,
        first_name:  row.first_name,
        last_name:   row.last_name,
        created_at:  row.created_at,
        last_login:  row.last_login,
    };
    return { user };
}

// ─── Session creation ─────────────────────────────────────────────────────────

export function createSession(userId: number): string {
    const sid = crypto.randomUUID().replace(/-/g, "");
    const expiresAt = new Date(
        Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000
    ).toISOString();

    getDb().run(
        "INSERT INTO admin_sessions (id, user_id, expires_at) VALUES (?, ?, ?)",
        [sid, userId, expiresAt]
    );
    return sid;
}

// ─── Session cookie helpers ───────────────────────────────────────────────────

export function sessionCookie(sid: string): string {
    return `${SESSION_COOKIE}=${sid}; Path=/admin; HttpOnly; SameSite=Strict`;
}

export function clearSessionCookie(): string {
    return `${SESSION_COOKIE}=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export function destroySession(sid: string): void {
    getDb().run("DELETE FROM admin_sessions WHERE id = ?", [sid]);
}

// ─── Auth guard ───────────────────────────────────────────────────────────────

/**
 * Call at the top of every protected admin handler.
 * Returns the session or a redirect Response to /admin/login.
 */
export function requireAuth(
    request: Request
): AdminSession | Response {
    const session = getSession(request);
    if (!session) {
        const returnTo = encodeURIComponent(new URL(request.url).pathname);
        return Response.redirect(`/admin/login?next=${returnTo}`, 302);
    }
    return session;
}
```

**`src/admin/views/login.tsx`**

```typescript
import { getDb } from "#/db/client";
import AdminLayout from "#/admin/components/admin-layout";
import { createSession, sessionCookie, destroySession, getSession, clearSessionCookie } from "#/admin/middleware";
import type { ActionProps } from "#/routes";

// GET /admin/login
export async function loginPage({ request }: ActionProps<"/admin/login", undefined>) {
    const next = new URL(request.url).searchParams.get("next") ?? "/admin";
    return (
        <AdminLayout title="Sign In" minimal>
            <div className="min-h-screen flex items-center justify-center bg-gray-100">
                <form
                    method="POST"
                    action="/admin/login"
                    className="bg-white p-8 rounded shadow w-full max-w-sm space-y-4"
                >
                    <h1 className="text-xl font-bold">Admin Sign In</h1>
                    <input type="hidden" name="next" value={next} />
                    <div>
                        <label className="block text-sm font-medium mb-1">Username</label>
                        <input
                            name="username"
                            type="text"
                            required
                            autoFocus
                            className="w-full border rounded px-3 py-2"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium mb-1">Password</label>
                        <input
                            name="password"
                            type="password"
                            required
                            className="w-full border rounded px-3 py-2"
                        />
                    </div>
                    <button
                        type="submit"
                        className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700"
                    >
                        Sign In
                    </button>
                </form>
            </div>
        </AdminLayout>
    );
}

// POST /admin/login
export async function loginAction({ request }: ActionProps<"/admin/login", undefined>) {
    const data = await request.formData();
    const username = String(data.get("username") ?? "");
    const password = String(data.get("password") ?? "");
    const next     = String(data.get("next") ?? "/admin");

    const db = getDb();
    const user = db
        .query<{ id: number; password: string; is_active: number }, [string]>(
            "SELECT id, password, is_active FROM admin_users WHERE username = ?"
        )
        .get(username);

    const valid = user && user.is_active && await Bun.password.verify(password, user.password);
    if (!valid) {
        // Re-render login with error
        return (
            <AdminLayout title="Sign In" minimal>
                <div className="min-h-screen flex items-center justify-center bg-gray-100">
                    <form
                        method="POST"
                        action="/admin/login"
                        className="bg-white p-8 rounded shadow w-full max-w-sm space-y-4"
                    >
                        <h1 className="text-xl font-bold">Admin Sign In</h1>
                        <p className="text-red-600 text-sm">Invalid username or password.</p>
                        <input type="hidden" name="next" value={next} />
                        <div>
                            <label className="block text-sm font-medium mb-1">Username</label>
                            <input name="username" type="text" required defaultValue={username}
                                className="w-full border rounded px-3 py-2" />
                        </div>
                        <div>
                            <label className="block text-sm font-medium mb-1">Password</label>
                            <input name="password" type="password" required
                                className="w-full border rounded px-3 py-2" />
                        </div>
                        <button type="submit"
                            className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700">
                            Sign In
                        </button>
                    </form>
                </div>
            </AdminLayout>
        );
    }

    const sid = createSession(user.id);
    db.run("UPDATE admin_users SET last_login = datetime('now') WHERE id = ?", [user.id]);

    // Safe redirect: only allow relative paths
    const redirectTo = next.startsWith("/") ? next : "/admin";
    return new Response(null, {
        status: 302,
        headers: {
            Location: redirectTo,
            "Set-Cookie": sessionCookie(sid),
        },
    });
}

// POST /admin/logout
export async function logoutAction({ request }: ActionProps<"/admin/logout", undefined>) {
    const cookieHeader = request.headers.get("cookie") ?? "";
    const sid = cookieHeader.split(";")
        .map((c) => c.trim().split("="))
        .find(([k]) => k === "admin_sid")?.[1];
    if (sid) destroySession(sid);

    return new Response(null, {
        status: 302,
        headers: {
            Location: "/admin/login",
            "Set-Cookie": clearSessionCookie(),
        },
    });
}
```

---

## 10. Admin Middleware

Instead of a traditional middleware layer, each admin handler calls `requireAuth`
at the top. A thin wrapper function keeps it DRY:

```typescript
// src/admin/index.ts
import { requireAuth } from "#/admin/middleware";
import type { ActionProps, ActionResult } from "#/routes";

type AdminHandler<TPath extends string> = (
    props: ActionProps<TPath, undefined>,
    session: NonNullable<ReturnType<typeof getSession>>
) => Promise<ActionResult> | ActionResult;

/**
 * Wraps an admin handler with session loading and auth guard.
 *
 * Usage:
 *   get("/admin/:resource", adminHandler(listView))
 */
export function adminHandler<TPath extends string>(
    fn: AdminHandler<TPath>
): (props: ActionProps<TPath, undefined>) => Promise<ActionResult> {
    return async (props) => {
        const auth = requireAuth(props.request);
        if (auth instanceof Response) return auth;
        return fn(props, auth);
    };
}
```

---

## 11. URL Architecture

All admin URLs live under `/admin`. The `:resource` segment maps to a key in the
registry (`"users"`, `"groups"`, `"products"`, …).

```
GET    /admin                            → dashboard (recent log, registered models)
GET    /admin/login                      → login form
POST   /admin/login                      → authenticate
POST   /admin/logout                     → sign out

GET    /admin/:resource                  → list view  (search, filter, sort, paginate)
GET    /admin/:resource/new              → create form
POST   /admin/:resource                  → create action → redirect to list
GET    /admin/:resource/:id/edit         → edit form
PUT    /admin/:resource/:id              → update action → redirect to list (via _method)
GET    /admin/:resource/:id/delete       → delete confirmation
DELETE /admin/:resource/:id              → delete action → redirect to list (via _method)
GET    /admin/:resource/:id/history      → audit trail for one object
```

**URL name conventions** (for `buildHref` / `<Link>`):

| Action | Path |
|---|---|
| List | `/admin/users` |
| New | `/admin/users/new` |
| Edit | `/admin/users/42/edit` |
| Delete confirm | `/admin/users/42/delete` |
| History | `/admin/users/42/history` |

---

## 12. Admin Route Table

Add to `src/routes/index.tsx` (or a separate `src/admin/routes.ts` that gets
spread in):

```typescript
import { adminHandler } from "#/admin/index";
import { loginPage, loginAction, logoutAction } from "#/admin/views/login";
import { dashboardPage } from "#/admin/views/dashboard";
import { listView } from "#/admin/views/list";
import { newForm, editForm } from "#/admin/views/form";
import { deleteConfirm } from "#/admin/views/delete";
import { historyView } from "#/admin/views/history";
import { createAction, updateAction, deleteAction } from "#/admin/views/actions";

export const adminRoutes = [
    // Auth (no guard)
    get("/admin/login",  loginPage),
    post("/admin/login", loginAction),
    post("/admin/logout", logoutAction),

    // Dashboard
    get("/admin", adminHandler(dashboardPage)),

    // Resource CRUD
    get("/admin/:resource",                adminHandler(listView)),
    get("/admin/:resource/new",            adminHandler(newForm)),
    post("/admin/:resource",               adminHandler(createAction)),
    get("/admin/:resource/:id/edit",       adminHandler(editForm)),
    put("/admin/:resource/:id",            adminHandler(updateAction)),
    get("/admin/:resource/:id/delete",     adminHandler(deleteConfirm)),
    del("/admin/:resource/:id",            adminHandler(deleteAction)),
    get("/admin/:resource/:id/history",    adminHandler(historyView)),
] as const;

// In the main routes array:
const routes = [
    get("/", HomePage),
    ...adminRoutes,   // ← note: 'as const' on adminRoutes array is fine for spreading
    ...
] as const;
```

> **Note:** Because `:resource` is a dynamic param the `Link` component can't
> statically validate admin paths — use plain `<a href={...}>` or `buildHref()`
> inside admin views.

---

## 13. Form Building System

**`src/admin/components/field.tsx`**

```typescript
import type { FieldDef } from "#/admin/registry";

type FieldProps = {
    field: FieldDef;
    value?: unknown;
    error?: string;
};

export function Field({ field, value, error }: FieldProps) {
    const base = "w-full border rounded px-3 py-2 text-sm";
    const err  = error ? "border-red-500" : "border-gray-300";

    return (
        <div className="space-y-1">
            <label className="block text-sm font-medium text-gray-700">
                {field.label}
                {field.required && <span className="text-red-500 ml-1">*</span>}
            </label>

            {field.type === "boolean" ? (
                <input
                    type="checkbox"
                    name={field.name}
                    value="1"
                    defaultChecked={Boolean(value)}
                    disabled={field.readonly}
                    className="h-4 w-4"
                />
            ) : field.type === "select" && field.choices ? (
                <select
                    name={field.name}
                    defaultValue={String(value ?? "")}
                    disabled={field.readonly}
                    className={`${base} ${err}`}
                >
                    <option value="">— Select —</option>
                    {field.choices.map((c) => (
                        <option key={c.value} value={c.value}>
                            {c.label}
                        </option>
                    ))}
                </select>
            ) : field.type === "textarea" ? (
                <textarea
                    name={field.name}
                    defaultValue={String(value ?? "")}
                    readOnly={field.readonly}
                    rows={4}
                    className={`${base} ${err}`}
                />
            ) : (
                <input
                    type={field.type}
                    name={field.name}
                    defaultValue={field.type === "password" ? "" : String(value ?? "")}
                    readOnly={field.readonly}
                    required={field.required}
                    placeholder={field.type === "password" && !field.required ? "Leave blank to keep current" : undefined}
                    className={`${base} ${err}`}
                />
            )}

            {error && <p className="text-red-600 text-xs">{error}</p>}
        </div>
    );
}
```

**`src/admin/components/form-errors.tsx`**

```typescript
type Props = { errors: Record<string, string> };

export function FormErrors({ errors }: Props) {
    const messages = Object.values(errors);
    if (messages.length === 0) return null;
    return (
        <div className="bg-red-50 border border-red-300 text-red-700 rounded p-4 text-sm space-y-1">
            <p className="font-semibold">Please fix the following errors:</p>
            <ul className="list-disc list-inside">
                {messages.map((m, i) => <li key={i}>{m}</li>)}
            </ul>
        </div>
    );
}
```

---

## 14. Admin Layout Component

**`src/admin/components/admin-layout.tsx`**

```typescript
import { getAllResources } from "#/admin/registry";

type Props = {
    title: string;
    children: React.ReactNode;
    minimal?: boolean;   // true = login page (no sidebar)
    currentResource?: string;
};

export default function AdminLayout({ title, children, minimal, currentResource }: Props) {
    const resources = minimal ? [] : getAllResources();

    return (
        <html lang="en">
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <title>{title} — Admin</title>
                <link rel="stylesheet" href="/public/styles.css" />
            </head>
            <body className="bg-gray-100 text-gray-900">
                {minimal ? (
                    children
                ) : (
                    <div className="flex min-h-screen">
                        {/* Sidebar */}
                        <nav className="w-56 bg-gray-900 text-gray-100 flex flex-col">
                            <a href="/admin" className="px-4 py-4 font-bold text-white text-lg border-b border-gray-700">
                                ⚙ Admin
                            </a>
                            <div className="flex-1 py-4 space-y-1">
                                {resources.map(({ resource, admin }) => (
                                    <a
                                        key={resource}
                                        href={`/admin/${resource}`}
                                        className={`block px-4 py-2 text-sm hover:bg-gray-700 ${
                                            currentResource === resource ? "bg-gray-700 font-medium" : ""
                                        }`}
                                    >
                                        {admin.labelPlural}
                                    </a>
                                ))}
                            </div>
                            <form method="POST" action="/admin/logout" className="p-4 border-t border-gray-700">
                                <button type="submit" className="text-sm text-gray-400 hover:text-white">
                                    Sign Out
                                </button>
                            </form>
                        </nav>

                        {/* Main content */}
                        <main className="flex-1 overflow-auto">
                            <header className="bg-white border-b px-6 py-3 flex items-center justify-between">
                                <h1 className="text-lg font-semibold">{title}</h1>
                            </header>
                            <div className="p-6">{children}</div>
                        </main>
                    </div>
                )}
            </body>
        </html>
    );
}
```

---

## 15. Dashboard Page

**`src/admin/views/dashboard.tsx`**

```typescript
import AdminLayout from "#/admin/components/admin-layout";
import { getAllResources } from "#/admin/registry";
import { getDb } from "#/db/client";
import type { AdminLogRow } from "#/db/types";
import type { AdminSession } from "#/admin/middleware";
import type { ActionProps } from "#/routes";

export async function dashboardPage(
    _props: ActionProps<"/admin", undefined>,
    session: AdminSession
) {
    const db = getDb();
    const recentLog = db
        .query<AdminLogRow & { username: string }, []>(
            `SELECT l.*, u.username
             FROM admin_log l
             JOIN admin_users u ON u.id = l.user_id
             ORDER BY l.created_at DESC LIMIT 20`
        )
        .all();

    const resources = getAllResources();

    return (
        <AdminLayout title="Dashboard">
            <p className="text-sm text-gray-500 mb-6">
                Welcome back, <strong>{session.user.username}</strong>.
            </p>

            {/* Model cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-10">
                {resources.map(({ resource, admin }) => (
                    <a
                        key={resource}
                        href={`/admin/${resource}`}
                        className="bg-white rounded shadow p-4 hover:shadow-md transition"
                    >
                        <p className="font-semibold">{admin.labelPlural}</p>
                        <p className="text-xs text-gray-400 mt-1">Manage {admin.label.toLowerCase()}s</p>
                    </a>
                ))}
            </div>

            {/* Recent actions */}
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3">
                Recent Actions
            </h2>
            <div className="bg-white rounded shadow divide-y text-sm">
                {recentLog.map((entry) => (
                    <div key={entry.id} className="px-4 py-3 flex items-center gap-3">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                            entry.action === "add"    ? "bg-green-100 text-green-700" :
                            entry.action === "change" ? "bg-yellow-100 text-yellow-700" :
                                                        "bg-red-100 text-red-700"
                        }`}>
                            {entry.action}
                        </span>
                        <span className="flex-1 truncate">
                            <a href={`/admin/${entry.resource}/${entry.object_id}/history`}
                               className="hover:underline">
                                {entry.object_repr}
                            </a>
                            {" "}
                            <span className="text-gray-400">in {entry.resource}</span>
                        </span>
                        <span className="text-gray-400 shrink-0">{entry.username}</span>
                        <span className="text-gray-400 shrink-0 text-xs">{entry.created_at}</span>
                    </div>
                ))}
                {recentLog.length === 0 && (
                    <p className="px-4 py-3 text-gray-400">No actions yet.</p>
                )}
            </div>
        </AdminLayout>
    );
}
```

---

## 16. List View (Changelist)

**`src/admin/views/list.tsx`**

```typescript
import AdminLayout from "#/admin/components/admin-layout";
import { getModelAdmin } from "#/admin/registry";
import type { AdminSession } from "#/admin/middleware";
import type { ActionProps } from "#/routes";

export async function listView(
    { params, request }: ActionProps<"/admin/:resource", undefined>,
    session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const url    = new URL(request.url);
    const search = url.searchParams.get("q")       ?? undefined;
    const orderBy = url.searchParams.get("order")  ?? admin.defaultOrdering;
    const page   = Math.max(1, Number(url.searchParams.get("page") ?? "1"));
    const perPage = admin.perPage ?? 25;

    // Build active filters from query params
    const filters: Record<string, string> = {};
    for (const filter of (admin.listFilters ?? [])) {
        const v = url.searchParams.get(filter.key);
        if (v) filters[filter.key] = v;
    }

    const { rows, total } = await admin.list({ search, filters, orderBy, page, perPage });
    const totalPages = Math.ceil(total / perPage);

    const buildUrl = (overrides: Record<string, string | number | undefined>) => {
        const p = new URLSearchParams(url.searchParams);
        for (const [k, v] of Object.entries(overrides)) {
            if (v == null) p.delete(k);
            else p.set(k, String(v));
        }
        return `/admin/${params.resource}?${p.toString()}`;
    };

    return (
        <AdminLayout title={admin.labelPlural} currentResource={params.resource}>
            <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold">{admin.labelPlural}</h2>
                <a
                    href={`/admin/${params.resource}/new`}
                    className="bg-blue-600 text-white text-sm px-4 py-2 rounded hover:bg-blue-700"
                >
                    + Add {admin.label}
                </a>
            </div>

            {/* Search */}
            <form method="GET" className="mb-4 flex gap-2">
                <input
                    name="q"
                    defaultValue={search ?? ""}
                    placeholder={`Search ${admin.labelPlural.toLowerCase()}…`}
                    className="border rounded px-3 py-1.5 text-sm flex-1"
                />
                <button type="submit" className="bg-gray-800 text-white text-sm px-4 py-1.5 rounded">
                    Search
                </button>
                {search && (
                    <a href={`/admin/${params.resource}`} className="text-sm text-gray-500 self-center hover:underline">
                        Clear
                    </a>
                )}
            </form>

            {/* Filters */}
            {(admin.listFilters ?? []).length > 0 && (
                <div className="flex gap-3 mb-4 flex-wrap">
                    {admin.listFilters!.map((filter) => (
                        <div key={filter.key} className="flex items-center gap-1 text-sm">
                            <span className="text-gray-500">{filter.label}:</span>
                            <a href={buildUrl({ [filter.key]: undefined, page: 1 })}
                               className={`px-2 py-0.5 rounded ${!filters[filter.key] ? "bg-blue-600 text-white" : "bg-gray-200 hover:bg-gray-300"}`}>
                                All
                            </a>
                            {filter.choices.map((c) => (
                                <a
                                    key={c.value}
                                    href={buildUrl({ [filter.key]: c.value, page: 1 })}
                                    className={`px-2 py-0.5 rounded ${filters[filter.key] === c.value ? "bg-blue-600 text-white" : "bg-gray-200 hover:bg-gray-300"}`}
                                >
                                    {c.label}
                                </a>
                            ))}
                        </div>
                    ))}
                </div>
            )}

            {/* Table */}
            <div className="bg-white rounded shadow overflow-hidden mb-4">
                <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b">
                        <tr>
                            {admin.listColumns.map((col) => (
                                <th key={col.key} className="px-4 py-3 text-left font-medium text-gray-600">
                                    {col.sortable ? (
                                        <a
                                            href={buildUrl({ order: orderBy === col.key ? `-${col.key}` : col.key })}
                                            className="hover:text-blue-600 flex items-center gap-1"
                                        >
                                            {col.label}
                                            {orderBy === col.key && "↑"}
                                            {orderBy === `-${col.key}` && "↓"}
                                        </a>
                                    ) : col.label}
                                </th>
                            ))}
                            <th className="px-4 py-3"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {rows.map((row) => (
                            <tr key={String(row.id)} className="hover:bg-gray-50">
                                {admin.listColumns.map((col) => (
                                    <td key={col.key} className="px-4 py-3 text-gray-700">
                                        {col.render ? col.render(row) : String(row[col.key] ?? "—")}
                                    </td>
                                ))}
                                <td className="px-4 py-3 text-right space-x-3">
                                    <a href={`/admin/${params.resource}/${row.id}/edit`}
                                       className="text-blue-600 hover:underline">Edit</a>
                                    <a href={`/admin/${params.resource}/${row.id}/delete`}
                                       className="text-red-600 hover:underline">Delete</a>
                                </td>
                            </tr>
                        ))}
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={admin.listColumns.length + 1} className="px-4 py-8 text-center text-gray-400">
                                    No {admin.labelPlural.toLowerCase()} found.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center gap-3 text-sm">
                {page > 1 && (
                    <a href={buildUrl({ page: page - 1 })} className="text-blue-600 hover:underline">← Previous</a>
                )}
                <span className="text-gray-500">
                    Page {page} of {totalPages} — {total} total
                </span>
                {page < totalPages && (
                    <a href={buildUrl({ page: page + 1 })} className="text-blue-600 hover:underline">Next →</a>
                )}
            </div>
        </AdminLayout>
    );
}
```

---

## 17. Create / Edit View

**`src/admin/views/form.tsx`**

```typescript
import AdminLayout from "#/admin/components/admin-layout";
import { Field } from "#/admin/components/field";
import { FormErrors } from "#/admin/components/form-errors";
import { getModelAdmin } from "#/admin/registry";
import { logAdd, logChange } from "#/admin/log";
import type { AdminSession } from "#/admin/middleware";
import type { ActionProps } from "#/routes";

// GET /admin/:resource/new
export async function newForm(
    { params }: ActionProps<"/admin/:resource/new", undefined>,
    _session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const fields = await admin.getFields();
    return (
        <AdminLayout title={`Add ${admin.label}`} currentResource={params.resource}>
            <h2 className="text-xl font-semibold mb-6">Add {admin.label}</h2>
            <form method="POST" action={`/admin/${params.resource}`}
                  className="bg-white rounded shadow p-6 space-y-5 max-w-2xl">
                {fields.map((f) => <Field key={f.name} field={f} />)}
                <div className="flex gap-3 pt-2">
                    <button type="submit"
                            className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 text-sm">
                        Save
                    </button>
                    <a href={`/admin/${params.resource}`}
                       className="text-sm text-gray-500 self-center hover:underline">
                        Cancel
                    </a>
                </div>
            </form>
        </AdminLayout>
    );
}

// GET /admin/:resource/:id/edit
export async function editForm(
    { params }: ActionProps<"/admin/:resource/:id/edit", undefined>,
    _session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const row = await admin.get(params.id);
    if (!row) return new Response("Not Found", { status: 404 });

    const fields = await admin.getFields(params.id);

    return (
        <AdminLayout title={`Edit ${admin.label}`} currentResource={params.resource}>
            <h2 className="text-xl font-semibold mb-6">
                Edit {admin.label}: <span className="font-normal">{admin.repr(row)}</span>
            </h2>
            <form
                method="POST"
                action={`/admin/${params.resource}/${params.id}`}
                className="bg-white rounded shadow p-6 space-y-5 max-w-2xl"
            >
                <input type="hidden" name="_method" value="PUT" />
                {fields.map((f) => (
                    <Field key={f.name} field={f} value={row[f.name]} />
                ))}
                <div className="flex gap-3 pt-2">
                    <button type="submit"
                            className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 text-sm">
                        Save Changes
                    </button>
                    <a href={`/admin/${params.resource}/${params.id}/history`}
                       className="text-sm text-gray-500 self-center hover:underline">
                        History
                    </a>
                    <a href={`/admin/${params.resource}`}
                       className="text-sm text-gray-500 self-center hover:underline">
                        Cancel
                    </a>
                </div>
            </form>
        </AdminLayout>
    );
}
```

**`src/admin/views/actions.ts`**

```typescript
import { getModelAdmin } from "#/admin/registry";
import { logAdd, logChange, logDelete } from "#/admin/log";
import type { AdminSession } from "#/admin/middleware";
import type { ActionProps } from "#/routes";

// POST /admin/:resource
export async function createAction(
    { params, request }: ActionProps<"/admin/:resource", undefined>,
    session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const data = await request.formData();
    const { id, errors } = await admin.create(data);

    if (errors) {
        // Re-render form with errors — in a real impl pass errors back through
        // query params or a flash mechanism; simplest: re-render the new form
        return Response.redirect(`/admin/${params.resource}/new?error=1`, 302);
    }

    const row = await admin.get(id);
    if (row) logAdd(session.user.id, params.resource, id, admin.repr(row));

    return Response.redirect(`/admin/${params.resource}`, 303);
}

// PUT /admin/:resource/:id  (via _method override)
export async function updateAction(
    { params, request }: ActionProps<"/admin/:resource/:id", undefined>,
    session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const before = await admin.get(params.id);
    if (!before) return new Response("Not Found", { status: 404 });

    const data = await request.formData();
    const { errors } = await admin.update(params.id, data);

    if (errors) {
        return Response.redirect(`/admin/${params.resource}/${params.id}/edit?error=1`, 302);
    }

    const after = await admin.get(params.id);
    if (after) {
        const changed = Object.keys(Object.fromEntries(data.entries())).filter(
            (k) => String(before[k] ?? "") !== String(after[k] ?? "")
        );
        logChange(session.user.id, params.resource, params.id, admin.repr(after), changed);
    }

    return Response.redirect(`/admin/${params.resource}`, 303);
}

// DELETE /admin/:resource/:id  (via _method override)
export async function deleteAction(
    { params }: ActionProps<"/admin/:resource/:id", undefined>,
    session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const row = await admin.get(params.id);
    if (!row) return new Response("Not Found", { status: 404 });

    const repr = admin.repr(row);
    await admin.delete(params.id);
    logDelete(session.user.id, params.resource, params.id, repr);

    return Response.redirect(`/admin/${params.resource}`, 303);
}
```

---

## 18. Delete Confirmation View

**`src/admin/views/delete.tsx`**

```typescript
import AdminLayout from "#/admin/components/admin-layout";
import { getModelAdmin } from "#/admin/registry";
import type { AdminSession } from "#/admin/middleware";
import type { ActionProps } from "#/routes";

export async function deleteConfirm(
    { params }: ActionProps<"/admin/:resource/:id/delete", undefined>,
    _session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const row = await admin.get(params.id);
    if (!row) return new Response("Not Found", { status: 404 });

    return (
        <AdminLayout title={`Delete ${admin.label}`} currentResource={params.resource}>
            <div className="max-w-lg">
                <h2 className="text-xl font-semibold mb-4 text-red-700">
                    Confirm Deletion
                </h2>
                <p className="mb-6 text-gray-700">
                    Are you sure you want to delete{" "}
                    <strong>{admin.label}: {admin.repr(row)}</strong>?
                    This action cannot be undone.
                </p>
                <div className="flex gap-4">
                    <form
                        method="POST"
                        action={`/admin/${params.resource}/${params.id}`}
                    >
                        <input type="hidden" name="_method" value="DELETE" />
                        <button
                            type="submit"
                            className="bg-red-600 text-white px-6 py-2 rounded hover:bg-red-700 text-sm"
                        >
                            Yes, Delete
                        </button>
                    </form>
                    <a
                        href={`/admin/${params.resource}`}
                        className="text-sm text-gray-500 self-center hover:underline"
                    >
                        Cancel
                    </a>
                </div>
            </div>
        </AdminLayout>
    );
}
```

---

## 19. History / Audit Log View

**`src/admin/log.ts`**

```typescript
import { getDb } from "#/db/client";

export function logAdd(
    userId: number,
    resource: string,
    objectId: string,
    objectRepr: string
): void {
    getDb().run(
        `INSERT INTO admin_log (user_id, resource, object_id, object_repr, action)
         VALUES (?, ?, ?, ?, 'add')`,
        [userId, resource, objectId, objectRepr]
    );
}

export function logChange(
    userId: number,
    resource: string,
    objectId: string,
    objectRepr: string,
    changedFields: string[]
): void {
    getDb().run(
        `INSERT INTO admin_log (user_id, resource, object_id, object_repr, action, changed_fields)
         VALUES (?, ?, ?, ?, 'change', ?)`,
        [userId, resource, objectId, objectRepr, JSON.stringify(changedFields)]
    );
}

export function logDelete(
    userId: number,
    resource: string,
    objectId: string,
    objectRepr: string
): void {
    getDb().run(
        `INSERT INTO admin_log (user_id, resource, object_id, object_repr, action)
         VALUES (?, ?, ?, ?, 'delete')`,
        [userId, resource, objectId, objectRepr]
    );
}
```

**`src/admin/views/history.tsx`**

```typescript
import AdminLayout from "#/admin/components/admin-layout";
import { getModelAdmin } from "#/admin/registry";
import { getDb } from "#/db/client";
import type { AdminLogRow } from "#/db/types";
import type { AdminSession } from "#/admin/middleware";
import type { ActionProps } from "#/routes";

export async function historyView(
    { params }: ActionProps<"/admin/:resource/:id/history", undefined>,
    _session: AdminSession
) {
    const admin = getModelAdmin(params.resource);
    if (!admin) return new Response("Not Found", { status: 404 });

    const db = getDb();
    const entries = db
        .query<AdminLogRow & { username: string }, [string, string]>(
            `SELECT l.*, u.username
             FROM admin_log l
             JOIN admin_users u ON u.id = l.user_id
             WHERE l.resource = ? AND l.object_id = ?
             ORDER BY l.created_at DESC`
        )
        .all(params.resource, params.id);

    const row = await admin.get(params.id);

    return (
        <AdminLayout title="History" currentResource={params.resource}>
            <div className="mb-4 flex items-center gap-3">
                <a href={`/admin/${params.resource}`} className="text-sm text-gray-500 hover:underline">
                    ← {admin.labelPlural}
                </a>
                {row && (
                    <a href={`/admin/${params.resource}/${params.id}/edit`}
                       className="text-sm text-blue-600 hover:underline">
                        Edit {admin.repr(row)}
                    </a>
                )}
            </div>

            <h2 className="text-xl font-semibold mb-4">Change History</h2>

            <div className="bg-white rounded shadow divide-y text-sm">
                {entries.map((e) => (
                    <div key={e.id} className="px-4 py-3 flex items-start gap-3">
                        <span className={`mt-0.5 text-xs px-2 py-0.5 rounded font-medium shrink-0 ${
                            e.action === "add"    ? "bg-green-100 text-green-700" :
                            e.action === "change" ? "bg-yellow-100 text-yellow-700" :
                                                    "bg-red-100 text-red-700"
                        }`}>
                            {e.action}
                        </span>
                        <div className="flex-1">
                            {e.action === "change" && e.changed_fields && (
                                <p className="text-gray-600">
                                    Changed: {(JSON.parse(e.changed_fields) as string[]).join(", ")}
                                </p>
                            )}
                            <p className="text-gray-400 text-xs mt-0.5">
                                {e.username} — {e.created_at}
                            </p>
                        </div>
                    </div>
                ))}
                {entries.length === 0 && (
                    <p className="px-4 py-6 text-gray-400 text-center">No history yet.</p>
                )}
            </div>
        </AdminLayout>
    );
}
```

---

## 20. Permissions System

**`src/admin/permissions.ts`**

```typescript
import { getDb } from "#/db/client";
import type { AdminUserRow } from "#/db/types";

type Action = "view" | "add" | "change" | "delete";

/**
 * Check if a user has a specific permission on a resource.
 * Superusers always return true.
 */
export function hasPerm(
    user: AdminUserRow,
    resource: string,
    action: Action
): boolean {
    if (user.is_superuser) return true;
    if (!user.is_active)   return false;

    const db = getDb();

    // Direct user permission
    const direct = db
        .query<{ id: number }, [number, string, string]>(
            `SELECT p.id FROM admin_permissions p
             JOIN admin_user_permissions up ON up.permission_id = p.id
             WHERE up.user_id = ? AND p.resource = ? AND p.action = ?
             LIMIT 1`
        )
        .get(user.id, resource, action);
    if (direct) return true;

    // Group permission
    const group = db
        .query<{ id: number }, [number, string, string]>(
            `SELECT p.id FROM admin_permissions p
             JOIN admin_group_permissions gp ON gp.permission_id = p.id
             JOIN admin_user_groups ug       ON ug.group_id = gp.group_id
             WHERE ug.user_id = ? AND p.resource = ? AND p.action = ?
             LIMIT 1`
        )
        .get(user.id, resource, action);
    return Boolean(group);
}

/**
 * Seed the permissions table with all 4 actions for a resource.
 * Call this when registering a new ModelAdmin.
 */
export function ensurePermissions(resource: string): void {
    const db = getDb();
    const actions: Action[] = ["view", "add", "change", "delete"];
    for (const action of actions) {
        db.run(
            `INSERT OR IGNORE INTO admin_permissions (resource, action) VALUES (?, ?)`,
            [resource, action]
        );
    }
}
```

Extend `adminHandler` to accept an optional required action:

```typescript
// In src/admin/index.ts
export function adminHandler<TPath extends string>(
    fn: AdminHandler<TPath>,
    requiredAction?: "view" | "add" | "change" | "delete",
    getResource?: (params: Record<string, string>) => string
): (props: ActionProps<TPath, undefined>) => Promise<ActionResult> {
    return async (props) => {
        const auth = requireAuth(props.request);
        if (auth instanceof Response) return auth;

        if (requiredAction && getResource) {
            const resource = getResource(props.params as Record<string, string>);
            if (!hasPerm(auth.user, resource, requiredAction)) {
                return new Response("Forbidden", { status: 403 });
            }
        }

        return fn(props, auth);
    };
}
```

---

## 21. Implementation Phases

### Phase 1 — Foundation
- [ ] Install `golang-migrate` (`brew install golang-migrate`)
- [ ] Create `migrations/` directory with migration files from §5.3
- [ ] Run `bun run db:migrate` to apply schema
- [ ] Create `src/db/client.ts` (SQLite singleton, WAL mode)
- [ ] Create `src/db/types.ts` (row shape interfaces)
- [ ] Add method override in `src/admin/method-override.ts` and wire into `server.tsx`

### Phase 2 — Auth
- [ ] Create `src/admin/middleware.ts` (session CRUD, `requireAuth`)
- [ ] Create `src/admin/views/login.tsx` (`loginPage`, `loginAction`, `logoutAction`)
- [ ] Add login/logout routes to `src/routes/index.tsx`
- [ ] Add seed script to create the first superuser:
  ```typescript
  // scripts/create-superuser.ts
  import { getDb } from "#/db/client";
  const db = getDb();
  const hash = await Bun.password.hash("admin");
  db.run(`INSERT INTO admin_users (username,email,password,is_superuser) VALUES ('admin','admin@example.com',?,1)`, [hash]);
  console.log("Superuser created: admin / admin");
  ```

### Phase 3 — Registry & Layout
- [ ] Create `src/admin/registry.ts` (ModelAdmin interface + registry map)
- [ ] Create `src/admin/components/admin-layout.tsx`
- [ ] Create `src/admin/log.ts` (logAdd/logChange/logDelete)
- [ ] Create `src/admin/index.ts` (`adminHandler` wrapper)

### Phase 4 — Built-in Models
- [ ] Create `src/admin/models/users.ts` (UsersModelAdmin with full CRUD)
- [ ] Create `src/admin/models/groups.ts` (GroupsModelAdmin)
- [ ] Register both in `src/admin/index.ts`

### Phase 5 — Views
- [ ] `src/admin/views/dashboard.tsx`
- [ ] `src/admin/views/list.tsx`
- [ ] `src/admin/views/form.tsx` (newForm + editForm)
- [ ] `src/admin/views/actions.ts` (createAction, updateAction, deleteAction)
- [ ] `src/admin/views/delete.tsx`
- [ ] `src/admin/views/history.tsx`
- [ ] `src/admin/components/field.tsx`
- [ ] `src/admin/components/form-errors.tsx`

### Phase 6 — Route Wiring
- [ ] Add all admin routes to `src/routes/index.tsx`
- [ ] Test full CRUD flow for users via browser

### Phase 7 — Permissions
- [ ] Create `src/admin/permissions.ts` (`hasPerm`, `ensurePermissions`)
- [ ] Add permission seeds to model registration
- [ ] Add permission checks to `adminHandler` for list/new/edit/delete
- [ ] Build Groups model admin (manage which permissions each group has)

### Phase 8 — Your Domain Models
- [ ] Create migration for your app tables (e.g. `bun run db:create add_products`)
- [ ] Implement `ModelAdmin` for each table you want to manage
- [ ] Call `registerModel("products", productsAdmin)` in a central init file
- [ ] Import that init file in `src/server.tsx` to ensure registration runs on startup

---

## Quick Reference — Adding a New Managed Model

1. **Write the migration:**
   ```bash
   bun run db:create add_products
   # edit migrations/000003_add_products.up.sql
   bun run db:migrate
   ```

2. **Create ModelAdmin in `src/admin/models/products.ts`:**
   ```typescript
   import { registerModel } from "#/admin/registry";
   // implement ModelAdmin interface — list/get/getFields/create/update/delete/repr
   registerModel("products", productsAdmin);
   ```

3. **Import the file in `src/server.tsx`** (or a central init):
   ```typescript
   import "#/admin/models/products";   // side-effect: calls registerModel
   ```

The product will now appear in the sidebar, with full list/create/edit/delete/history automatically.
