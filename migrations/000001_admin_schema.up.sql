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
