-- Phase 41: inventory + assignment/return tracking (not asset financial
-- management -- no depreciation, no Finance/purchase-order integration).
-- One allocation row per assignment cycle rather than a single mutable
-- "current holder" column, so reassignment history survives.
CREATE TABLE IF NOT EXISTS company_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_tag VARCHAR(50) NOT NULL UNIQUE,
    category VARCHAR(30) NOT NULL CHECK (category IN
        ('laptop', 'desktop', 'mobile', 'sim', 'monitor', 'keyboard', 'mouse', 'access_card', 'id_card', 'software_license', 'vehicle', 'other')),
    name VARCHAR(150) NOT NULL,
    serial_number VARCHAR(100),
    purchase_date DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'assigned', 'maintenance', 'retired')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE SEQUENCE IF NOT EXISTS asset_tag_seq START 1;

CREATE TABLE IF NOT EXISTS asset_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES company_assets(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,
    returned_date DATE,
    return_condition TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_asset_allocations_asset ON asset_allocations(asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_allocations_employee ON asset_allocations(employee_id);
