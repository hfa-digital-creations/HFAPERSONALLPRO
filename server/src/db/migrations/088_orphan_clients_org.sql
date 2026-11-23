-- Clients created without an organization (e.g. by the AI assistant
-- before its tools were organization-scoped) were invisible to every
-- org admin. Attach them to their owner's organization, or — when the
-- platform has exactly one organization — to that one, the same backfill
-- 070_organizations_rbac.sql applied to everything else.
UPDATE clients c SET organization_id = u.organization_id
FROM users u
WHERE c.organization_id IS NULL AND c.owner_id = u.id AND u.organization_id IS NOT NULL;

UPDATE clients SET organization_id = (SELECT id FROM organizations LIMIT 1)
WHERE organization_id IS NULL AND (SELECT count(*) FROM organizations) = 1;
