-- Multi-tenant organizations + granular resource.action RBAC, scoped to
-- the "core modules" the business actually asked to isolate: users,
-- clients, projects, tasks, invoices, proposals, deals. Marketing/HR/
-- Knowledge/Automation/etc. stay governed by the existing coarse
-- per-user feature-toggle system (user_feature_overrides, 068) rather
-- than being retrofitted into per-organization isolation this pass.
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every record that exists today belongs to the one real business
-- running this app — backfilled into a real "HFA Digital Creations"
-- organization so existing data is never orphaned or reset, per the
-- explicit "do not delete/reset existing data" requirement.
INSERT INTO organizations (name, status)
SELECT 'HFA Digital Creations', 'active'
WHERE NOT EXISTS (SELECT 1 FROM organizations WHERE name = 'HFA Digital Creations');

DO $$
DECLARE
    default_org_id UUID;
BEGIN
    SELECT id INTO default_org_id FROM organizations WHERE name = 'HFA Digital Creations' LIMIT 1;

    -- super_admin rows are intentionally left with organization_id = NULL
    -- (system-wide, not scoped to any single tenant); every other
    -- existing user is backfilled into the default org.
    ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
    UPDATE users SET organization_id = default_org_id WHERE role <> 'super_admin' AND organization_id IS NULL;

    ALTER TABLE clients ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
    UPDATE clients SET organization_id = default_org_id WHERE organization_id IS NULL;

    ALTER TABLE projects ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
    UPDATE projects SET organization_id = default_org_id WHERE organization_id IS NULL;

    -- Denormalized onto tasks (rather than joined through projects) on
    -- purpose — tasks are reached by many endpoints keyed on task id,
    -- checklist id, comment id, attachment id, etc., and a direct column
    -- makes every one of those a single-column check instead of a join
    -- chain back to projects.
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
    UPDATE tasks t SET organization_id = p.organization_id FROM projects p WHERE t.project_id = p.id AND t.organization_id IS NULL;
    UPDATE tasks SET organization_id = default_org_id WHERE organization_id IS NULL;

    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
    UPDATE invoices i SET organization_id = c.organization_id FROM clients c WHERE i.client_id = c.id AND i.organization_id IS NULL;
    UPDATE invoices SET organization_id = default_org_id WHERE organization_id IS NULL;

    ALTER TABLE proposals ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
    UPDATE proposals p SET organization_id = c.organization_id FROM clients c WHERE p.client_id = c.id AND p.organization_id IS NULL;
    UPDATE proposals SET organization_id = default_org_id WHERE organization_id IS NULL;

    ALTER TABLE deals ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
    UPDATE deals d SET organization_id = c.organization_id FROM clients c WHERE d.client_id = c.id AND d.organization_id IS NULL;
    UPDATE deals SET organization_id = default_org_id WHERE organization_id IS NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_organization ON users(organization_id);
CREATE INDEX IF NOT EXISTS idx_clients_organization ON clients(organization_id);
CREATE INDEX IF NOT EXISTS idx_projects_organization ON projects(organization_id);
CREATE INDEX IF NOT EXISTS idx_tasks_organization ON tasks(organization_id);
CREATE INDEX IF NOT EXISTS idx_invoices_organization ON invoices(organization_id);
CREATE INDEX IF NOT EXISTS idx_proposals_organization ON proposals(organization_id);
CREATE INDEX IF NOT EXISTS idx_deals_organization ON deals(organization_id);

-- Also let user_invites/project_members carry an implicit org (through
-- the inviting/invited user) — no schema change needed there since
-- organization_id is read off the created user via users.organization_id.

-- Granular resource.action permission system — a finer-grained layer
-- alongside (not a replacement for) the existing module-level
-- user_feature_overrides. Only used for the 8 resources this phase
-- scopes: organizations, users, clients, projects, tasks, invoices,
-- proposals, deals.
CREATE TABLE IF NOT EXISTS role_default_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role VARCHAR(30) NOT NULL,
    resource VARCHAR(50) NOT NULL,
    action VARCHAR(20) NOT NULL,
    UNIQUE (role, resource, action)
);

-- Per-user explicit grants/revokes, layered on top of the role default
-- the same way user_feature_overrides layers on top of "enabled by
-- default" — a row here always wins over the role default for that
-- (resource, action) pair.
CREATE TABLE IF NOT EXISTS user_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resource VARCHAR(50) NOT NULL,
    action VARCHAR(20) NOT NULL,
    granted BOOLEAN NOT NULL DEFAULT true,
    granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, resource, action)
);
CREATE INDEX IF NOT EXISTS idx_user_permissions_user ON user_permissions(user_id);

-- ADMIN's sensible default permission set (per spec section 8) — never
-- includes organizations.create/delete or users.delete, so a fresh admin
-- can't create organizations or hard-delete accounts even before any
-- super admin has customized anything.
INSERT INTO role_default_permissions (role, resource, action)
SELECT * FROM (VALUES
    ('admin', 'organizations', 'view'),
    ('admin', 'organizations', 'edit'),
    ('admin', 'users', 'view'),
    ('admin', 'users', 'create'),
    ('admin', 'users', 'edit'),
    ('admin', 'clients', 'view'), ('admin', 'clients', 'create'), ('admin', 'clients', 'edit'), ('admin', 'clients', 'delete'),
    ('admin', 'projects', 'view'), ('admin', 'projects', 'create'), ('admin', 'projects', 'edit'), ('admin', 'projects', 'delete'),
    ('admin', 'tasks', 'view'), ('admin', 'tasks', 'create'), ('admin', 'tasks', 'edit'), ('admin', 'tasks', 'delete'),
    ('admin', 'invoices', 'view'), ('admin', 'invoices', 'create'), ('admin', 'invoices', 'edit'), ('admin', 'invoices', 'delete'),
    ('admin', 'proposals', 'view'), ('admin', 'proposals', 'create'), ('admin', 'proposals', 'edit'), ('admin', 'proposals', 'delete'),
    ('admin', 'deals', 'view'), ('admin', 'deals', 'create'), ('admin', 'deals', 'edit'), ('admin', 'deals', 'delete')
) AS v(role, resource, action)
ON CONFLICT (role, resource, action) DO NOTHING;

-- EMPLOYEE's minimal default — view-only on the core resources plus
-- basic task ownership (create/edit their own work), nothing
-- administrative. Additional access is granted per-employee via
-- user_permissions, not by widening this default.
INSERT INTO role_default_permissions (role, resource, action)
SELECT * FROM (VALUES
    ('employee', 'clients', 'view'),
    ('employee', 'projects', 'view'),
    ('employee', 'tasks', 'view'), ('employee', 'tasks', 'create'), ('employee', 'tasks', 'edit')
) AS v(role, resource, action)
ON CONFLICT (role, resource, action) DO NOTHING;
