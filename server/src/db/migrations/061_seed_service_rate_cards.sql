-- Seeds the service_rate_cards structure (category + sub-service +
-- description) matching the six real service areas already listed in
-- whatsappOrchestrator.js's system prompt. Deliberately leaves price
-- NULL on every row per the explicit decision not to invent real
-- business pricing — quotationGenerator.service.js only uses rows with
-- a non-null price (see listActivePricedRateCards), so nothing here is
-- usable in a real quotation until a human fills in real numbers via
-- Settings > Service Pricing. Runs once (migrations never re-apply), so
-- no ON CONFLICT guard is needed, matching 029_hr_leave_management.sql's
-- own seed-insert precedent.
INSERT INTO service_rate_cards (category, sub_service, description, price_type, sort_order) VALUES
    ('AI & Data', 'Data Pipeline / Engineering Project', 'Building or migrating data pipelines that move and transform business data reliably.', 'starting_at', 1),
    ('AI & Data', 'Custom ML Model Development', 'A machine learning model built for a specific business problem (forecasting, classification, recommendation, etc.).', 'starting_at', 2),
    ('AI & Data', 'AI Automation / Agent Integration', 'AI automation or agents integrated into existing business tools and workflows.', 'starting_at', 3),
    ('AI & Data', 'Analytics & BI Dashboard', 'A business intelligence dashboard for tracking real KPIs.', 'starting_at', 4),

    ('Website Development', 'Landing Page / Single Page', 'A single-page site — announcement, campaign, or simple presence.', 'fixed', 1),
    ('Website Development', 'Business Website (5-8 pages)', 'A custom-designed multi-page business website: Home, About, Services, Portfolio, Contact.', 'fixed', 2),
    ('Website Development', 'Multi-page Website (custom scope)', 'A larger custom website beyond the standard 5-8 page business site.', 'starting_at', 3),
    ('Website Development', 'Ecommerce Website', 'A full online store: product catalog, cart, and payment gateway integration.', 'starting_at', 4),
    ('Website Development', 'Custom Web App (React/Next.js/Node.js)', 'A bespoke web application beyond a marketing site — dashboards, portals, internal tools.', 'starting_at', 5),
    ('Website Development', 'Website Redesign', 'Redesigning and rebuilding an existing website.', 'starting_at', 6),
    ('Website Development', 'Technical SEO Setup', 'One-time technical SEO setup for a new or existing site.', 'fixed', 7),

    ('App Development', 'iOS App', 'A native iOS application.', 'starting_at', 1),
    ('App Development', 'Android App', 'A native Android application.', 'starting_at', 2),
    ('App Development', 'Cross-Platform App (iOS + Android)', 'One app codebase shipped to both iOS and Android.', 'starting_at', 3),
    ('App Development', 'UI/UX Design Only', 'App UI/UX design without development.', 'fixed', 4),
    ('App Development', 'App Store Submission & Support', 'Store listing, submission, and post-launch support.', 'fixed', 5),

    ('Ecommerce', 'Full Online Store Build', 'A complete ecommerce store build from scratch.', 'starting_at', 1),
    ('Ecommerce', 'Platform Migration', 'Migrating an existing store to a new ecommerce platform.', 'starting_at', 2),
    ('Ecommerce', 'Payment Gateway Integration', 'Integrating a payment gateway into an existing store.', 'fixed', 3),
    ('Ecommerce', 'Inventory / Order Management Setup', 'Setting up inventory and order management for a store.', 'fixed', 4),

    ('Digital Marketing', 'SEO (Monthly)', 'Ongoing search engine optimization.', 'monthly', 1),
    ('Digital Marketing', 'PPC / Google Ads Management (Monthly)', 'Ongoing Google Ads campaign management.', 'monthly', 2),
    ('Digital Marketing', 'Meta Ads Management (Monthly)', 'Ongoing Facebook/Instagram ad campaign management.', 'monthly', 3),
    ('Digital Marketing', 'Content Marketing (Monthly)', 'Ongoing content marketing (blog/articles/SEO content).', 'monthly', 4),
    ('Digital Marketing', 'Social Growth (Monthly)', 'Ongoing organic social media growth management.', 'monthly', 5),
    ('Digital Marketing', 'Email Funnel Automation (Setup)', 'One-time setup of an email marketing funnel.', 'fixed', 6),

    ('Social Media & Creative Services', 'Ad Shoot Production', 'A produced photo/video shoot for ad creative.', 'fixed', 1),
    ('Social Media & Creative Services', 'Founder / Personal Branding Content Package', 'A content package built around founder or personal branding.', 'fixed', 2),
    ('Social Media & Creative Services', 'Social Media Management (Monthly)', 'Ongoing social media account management and posting.', 'monthly', 3),
    ('Social Media & Creative Services', 'Reels / Shorts Video Editing (Per Video)', 'Short-form video editing, priced per video.', 'fixed', 4),
    ('Social Media & Creative Services', 'Content & Script Writing (Monthly)', 'Ongoing content and script writing.', 'monthly', 5);
