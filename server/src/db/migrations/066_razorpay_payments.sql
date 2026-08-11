-- Switches the payment gateway from Zoho Payments to Razorpay
-- (065_zoho_payments.sql already ran and created zoho_webhook_events,
-- but the table was empty — no real Zoho account was ever configured,
-- so nothing of value is lost renaming it). The invoices/payments
-- columns added in 065 (payment_link_url, payment_gateway, gateway,
-- gateway_payment_id, etc.) are already gateway-agnostic and need no
-- change — 'zoho' vs 'razorpay' is just a string value in
-- payments.gateway/invoices.payment_gateway, not a schema difference.
ALTER TABLE zoho_webhook_events RENAME TO razorpay_webhook_events;
