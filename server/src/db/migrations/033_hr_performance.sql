-- Phase 40: goals (flat trackable objectives, not a literal OKR tree) and
-- performance reviews. review_type includes 'peer' so self/manager/peer
-- reviews for the same period together deliver "360-degree feedback"
-- without inventing a separate peer-assignment/anonymity system.
CREATE TABLE IF NOT EXISTS employee_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    target_date DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed', 'at_risk')),
    progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS performance_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    review_period VARCHAR(50) NOT NULL,
    review_type VARCHAR(20) NOT NULL CHECK (review_type IN ('self', 'manager', 'peer')),
    reviewer_name VARCHAR(150),
    rating INT CHECK (rating BETWEEN 1 AND 5),
    strengths TEXT,
    areas_for_improvement TEXT,
    training_recommendation TEXT,
    recommendation VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (recommendation IN ('none', 'increment', 'promotion', 'pip')),
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'finalized')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_goals_employee ON employee_goals(employee_id);
CREATE INDEX IF NOT EXISTS idx_performance_reviews_employee ON performance_reviews(employee_id);
