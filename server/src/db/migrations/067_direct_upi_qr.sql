-- Tracks whether the direct UPI QR (quotationPayment.service.js) has
-- already been sent for an invoice, mirroring payment_link_sent_at's
-- role for the Razorpay link — both are independent, optional delivery
-- channels for the same invoice, so each needs its own "already sent"
-- guard against a repeated confirmation re-sending it.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS upi_qr_sent_at TIMESTAMPTZ;
