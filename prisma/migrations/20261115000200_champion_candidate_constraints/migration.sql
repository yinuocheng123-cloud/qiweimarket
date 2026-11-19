-- Extend only the explicitly named case flow; old candidate types keep old states.
-- No existing rows are rewritten or removed.
BEGIN;
ALTER TABLE "KnowledgeCandidate" DROP CONSTRAINT "KnowledgeCandidate_type_check";
ALTER TABLE "KnowledgeCandidate" ADD CONSTRAINT "KnowledgeCandidate_type_check"
  CHECK ("candidateType" IN ('FAQ', 'PRICE_OBJECTION', 'PRODUCT_KNOWLEDGE', 'SERVICE_KNOWLEDGE', 'CASE', 'SALES_SCRIPT', 'PROCESS_SOP', 'CUSTOMER_INSIGHT', 'COMPETITOR', 'OTHER', 'CHAMPION_PLAYBOOK'));
ALTER TABLE "KnowledgeCandidate" DROP CONSTRAINT "KnowledgeCandidate_status_check";
ALTER TABLE "KnowledgeCandidate" ADD CONSTRAINT "KnowledgeCandidate_status_check" CHECK (
  ("candidateType" = 'CHAMPION_PLAYBOOK' AND "status" IN ('DRAFT', 'PENDING', 'REJECTED', 'PUBLISHED', 'WITHDRAWN'))
  OR ("candidateType" <> 'CHAMPION_PLAYBOOK' AND "status" IN ('PENDING', 'APPROVED', 'REJECTED', 'MERGED'))
);
COMMIT;
