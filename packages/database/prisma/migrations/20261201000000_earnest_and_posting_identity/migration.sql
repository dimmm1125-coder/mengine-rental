BEGIN;

ALTER TABLE rooms ADD COLUMN current_earnest_bill_id uuid;
ALTER TABLE repair_work_orders ADD COLUMN credit_post_approval_id uuid;

-- 表所有者在迁移事务内补录旧审批的关联，应用角色始终受原租户策略约束。
ALTER TABLE rooms NO FORCE ROW LEVEL SECURITY;
ALTER TABLE repair_work_orders NO FORCE ROW LEVEL SECURITY;
ALTER TABLE approval_instances NO FORCE ROW LEVEL SECURITY;
ALTER TABLE domain_outbox_events NO FORCE ROW LEVEL SECURITY;
ALTER TABLE finance_bills NO FORCE ROW LEVEL SECURITY;

-- 固定历史已定房间的最近一笔定金。先选末笔，再判断方向，避免越过退款找回旧应收。
WITH latest AS (
  SELECT DISTINCT ON (b.company_id, b.room_id) b.company_id, b.room_id, b.id, b.trade_direction
  FROM finance_bills b JOIN rooms r ON r.company_id = b.company_id AND r.id = b.room_id
  WHERE b.source_type = 'DEPOSIT_EARNEST' AND r.lease_state = 'RESERVED' AND r.deleted_at IS NULL
  ORDER BY b.company_id, b.room_id, b.created_at DESC, b.id DESC
)
UPDATE rooms r SET current_earnest_bill_id = latest.id FROM latest
WHERE r.id = latest.room_id AND r.company_id = latest.company_id AND latest.trade_direction = 'RECEIVABLE';

UPDATE approval_instances a
SET payload_snapshot = a.payload_snapshot || jsonb_build_object('earnestBillId', e.payload->'billId')
FROM domain_outbox_events e
WHERE a.biz_scene = 'EARNEST_REGISTER' AND a.audit_status IN ('PENDING', 'IN_REVIEW')
  AND e.company_id = a.company_id AND e.aggregate_type = 'Room' AND e.aggregate_id = a.biz_entity_id
  AND e.event_type = 'room.deposit_registered' AND e.payload->>'approvalId' = a.id::text;

-- 旧退定快照只能关联提交时已存在的最后一笔定金应收。后来的预订不能替它补位。
UPDATE approval_instances a
SET payload_snapshot = a.payload_snapshot || jsonb_build_object('earnestBillId', (
  SELECT CASE WHEN b.trade_direction = 'RECEIVABLE' THEN b.id END
  FROM finance_bills b
  WHERE b.company_id = a.company_id AND b.room_id = a.biz_entity_id
    AND b.source_type = 'DEPOSIT_EARNEST' AND b.created_at <= a.submitted_at
  ORDER BY b.created_at DESC, b.id DESC LIMIT 1
))
WHERE a.biz_scene = 'EARNEST_REFUND' AND a.audit_status IN ('PENDING', 'IN_REVIEW');

-- 没有过定金账单的历史预订，仅在提交后房间从未变更时补录版本。
UPDATE approval_instances a
SET payload_snapshot = a.payload_snapshot || jsonb_build_object('earnestRoomVersion', r.version)
FROM rooms r
WHERE a.biz_scene IN ('EARNEST_REGISTER', 'EARNEST_REFUND') AND a.audit_status IN ('PENDING', 'IN_REVIEW')
  AND a.biz_entity_type = 'Room' AND r.company_id = a.company_id AND r.id = a.biz_entity_id
  AND r.lease_state = 'RESERVED' AND r.updated_at <= a.submitted_at
  AND NOT EXISTS (SELECT 1 FROM finance_bills b WHERE b.company_id = r.company_id AND b.room_id = r.id
                  AND b.source_type = 'DEPOSIT_EARNEST');

-- 老工单保留上次驳回之后的第一张待批单；同轮的其他审批不能代为建账。
UPDATE repair_work_orders w SET credit_post_approval_id = (
  SELECT a.id FROM approval_instances a
  WHERE a.company_id = w.company_id AND a.biz_entity_type = 'RepairWorkOrder'
    AND a.biz_entity_id = w.id AND a.biz_scene = 'REPAIR_CREDIT_POST'
    AND a.audit_status IN ('PENDING', 'IN_REVIEW')
    AND NOT EXISTS (
      SELECT 1 FROM approval_instances r
      WHERE r.company_id = a.company_id AND r.biz_entity_type = a.biz_entity_type
        AND r.biz_entity_id = a.biz_entity_id AND r.biz_scene = a.biz_scene
        AND r.audit_status = 'REJECTED' AND r.decided_at > a.submitted_at
    )
  ORDER BY a.submitted_at, a.id LIMIT 1
) WHERE w.credit_post_status = 'PENDING_POST' AND w.finance_bill_id IS NULL AND w.deleted_at IS NULL;

ALTER TABLE finance_bills FORCE ROW LEVEL SECURITY;
ALTER TABLE domain_outbox_events FORCE ROW LEVEL SECURITY;
ALTER TABLE approval_instances FORCE ROW LEVEL SECURITY;
ALTER TABLE repair_work_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE rooms FORCE ROW LEVEL SECURITY;
COMMIT;
