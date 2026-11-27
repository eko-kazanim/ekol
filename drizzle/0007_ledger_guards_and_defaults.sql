-- Append-only guards for the item history and both ledgers (AGENTS.md rule 1).
CREATE TRIGGER item_event_append_only BEFORE UPDATE OR DELETE ON item_event
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER item_event_no_truncate BEFORE TRUNCATE ON item_event
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER point_ledger_append_only BEFORE UPDATE OR DELETE ON point_ledger
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER point_ledger_no_truncate BEFORE TRUNCATE ON point_ledger
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER eco_ledger_append_only BEFORE UPDATE OR DELETE ON eco_ledger
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER eco_ledger_no_truncate BEFORE TRUNCATE ON eco_ledger
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
-- Weekly quotas agreed with the school manager: 5 brought and 3 taken per category.
INSERT INTO category_setting (school_id, category, weekly_bring_quota, weekly_take_quota)
SELECT s.id, c.category, 5, 3
FROM school s
CROSS JOIN (VALUES ('book'::product_category), ('toy'), ('clothing')) AS c(category)
ON CONFLICT DO NOTHING;
