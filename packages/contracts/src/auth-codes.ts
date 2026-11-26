export const AUTH_CODES = {
  // Top-level modules
  MODULE_HOME: 'home_page_manage',
  MODULE_LEASE: 'lease',
  MODULE_CONTRACT: 'treaty_contract',
  MODULE_FINANCE: 'finance',
  MODULE_APPROVAL: 'approval_center',
  MODULE_WECHAT: 'weixin_manage',
  MODULE_HR: 'attendance',
  MODULE_WORKFLOW: 'workflow_bpm',
  MODULE_MARKETING: 'other_service',
  MODULE_STATISTICS: 'statistics',
  MODULE_SYSTEM: 'system_code',

  // Core Phase-1 permissions (strictly matching 03-seed-reference.sql & openapi.yaml)
  LEASE_HOUSING_VIEW: 'lease:housing:view',
  LEASE_HOUSING_WRITE: 'lease:housing:write',
  LEASE_ROOM_STATE_CHANGE: 'lease:room:state_change',
  LEASE_ROOM_REGISTER_DEPOSIT: 'lease:room:register_deposit',
  LEASE_RESERVE_VIEW: 'lease:reserve:view',

  CONTRACT_TREATY_VIEW: 'contract:treaty:view',
  CONTRACT_TREATY_CREATE: 'contract:treaty:create',
  CONTRACT_TREATY_SIGN: 'contract:treaty:sign',
  CONTRACT_TREATY_CHECKOUT: 'contract:treaty:checkout',
  CONTRACT_ENTERPRISE_MANAGE: 'contract:enterprise:manage',

  FINANCE_BILL_VIEW: 'finance:bill:view',
  FINANCE_BILL_CREATE: 'finance:bill:create',
  FINANCE_BILL_SETTLE: 'finance:bill:settle',
  FINANCE_FLOW_VIEW: 'finance:flow:view',
  FINANCE_FLOW_AUDIT: 'finance:flow:audit',
  FINANCE_FLOW_CASHIER_FINAL: 'finance:flow:cashier_final',
  FINANCE_FLOW_REVERSE: 'finance:flow:reverse',
  FINANCE_PAYOUT_MANAGE: 'finance:payout:manage',
  FINANCE_INVOICE_MANAGE: 'finance:invoice:manage',

  APPROVAL_BUSINESS_VIEW: 'approval:business:view',
  APPROVAL_BUSINESS_DECIDE: 'approval:business:decide',
  APPROVAL_AUDIT_ALERT_ACK: 'approval:audit_alert:ack',

  SYSTEM_ORG_MANAGE: 'system:org:manage',
  SYSTEM_RBAC_MANAGE: 'system:rbac:manage',
  SYSTEM_DICTIONARY_MANAGE: 'system:dictionary:manage',
  SYSTEM_RULES_MANAGE: 'system:rules:manage',

  // Phase 2 reserved
  IOT_DEVICE_MANAGE: 'iot:device:manage',
  WORKORDER_REPAIR_MANAGE: 'workorder:repair:manage',

  // QFT 租赁管理 — 房源/租客精细操作码 (1:1 QFT verbatim codes)
  WHOLE_ADD_HOUSING: 'whole_add_housing',
  JOINT_ADD_HOUSING: 'joint_add_housing',
  FOCUS_ADD_HOUSING: 'focus_add_housing',
  FOCUS_HOUSING_ADD_ROOM: 'focus_housing_add_room',

  WHOLE_HOUSING_TENANT_UPDATE: 'whole_housing_tenant_update',
  JOINT_HOUSING_TENANT_UPDATE: 'joint_housing_tenant_update',
  FOCUS_HOUSING_TENANT_UPDATE: 'focus_housing_tenant_update',

  WHOLE_TENANT_UPDATE: 'whole_tenant_update',
  JOINT_TENANT_UPDATE: 'joint_tenant_update',
  FOCUS_TENANT_UPDATE: 'focus_tenant_update',

  WHOLE_LOOK_HOUSING_INFO: 'whole_look__housing_info', // QFT exact double underscore
  JOINT_LOOK_HOUSING_INFO: 'joint_look__housing_info', // QFT exact double underscore
  FOCUS_LOOK_HOUSING_INFO: 'focus_look_housing_info',

  WHOLE_LOOK_TENANT_INFO: 'whole_look_tenant_info',
  JOINT_LOOK_TENANT_INFO: 'joint_look_tenant_info',
  FOCUS_LOOK_TENANT_INFO: 'focus_look_tenant_info',

  WHOLE_MODIFY_PHONE: 'whole_modify_phone',
  JOINT_MODIFY_PHONE: 'joint_modify_phone',
  FOCUS_MODIFY_PHONE: 'focus_modify_phone',

  WHOLE_MODIFY_PHONE_TENANT: 'whole_modify_phone_tenant',
  JOINT_MODIFY_PHONE_TENANT: 'joint_modify_phone_tenant',
  FOCUS_MODIFY_TENANT_PHONE: 'focus_modify_tenant_phone', // QFT exact order

  // 业务员批量修改 & 管家分配 & 门店转移
  WHOLE_EDIT_HOUSING_SALEMAN: 'whole_edit_housing_saleman',
  JOINT_EDIT_HOUSING_SALEMAN: 'joint_edit_housing_saleman',
  FOCUS_EDIT_HOUSING_SALEMAN: 'focus_edit_housing_saleman',

  ADD_WHOLE_BURLER: 'add_whole_burler',
  ADD_JOINT_BURLER: 'add_joint_burler',
  ADD_FOCUS_BURLER: 'add_focus_burler',

  LEASE_HOUSING_TRANSFER_STORE: 'lease:housing:transfer_store',

  // 储备客源/房源批量转移 & 巡房换人
  RESERVE_BACTH_EDITSALESMAN: 'reserve_bacth_editsalesman',
  RESERVE_HOUSING_BATCH_SALEMAN: 'reserve_housing_batch_saleman',
  PATROL_HOUSE_CHANGE_USER: 'patrol_house_change_user',

  // 装修报表 (decorate_report)
  DECORATE_REPORT_VIEW: 'decorate_report',
  DECORATE_REPORT_OPERATE: 'decorate_report:operate',
  DECORATE_REPORT_AUDIT: 'decorate_report:audit',

  // 供应商 (supplier)
  SUPPLIER_VIEW: 'supplier_view',
  SUPPLIER_ADD: 'supplier_add',
  SUPPLIER_EDIT: 'supplier_edit',
  SUPPLIER_ENABLE: 'supplier_enable',

  // 资产管理 & 集中物品工单报表 (asset / goods_work_order_report)
  ASSET_VIEW: 'asset_view',
  ASSET_IMPORT: 'asset_import',
  ASSET_EXPORT: 'asset_export',
  ASSET_DELETE: 'asset_delete',
  GOODS_WORK_ORDER_VIEW: 'goods_work_order_view',
  GOODS_WORK_ORDER_OPERATE: 'goods_work_order_operate',
  GOODS_WORK_ORDER_EXPORT: 'goods_work_order_export',

  // 智能设备统一管理 & 批量核验 & 酒店订单
  SMART_DEVICE_UNIFIED_VIEW: 'smart_device_unified',
  LEASE_BATCH_CHECK_VIEW: 'lease:batch_check:view',
  LEASE_BATCH_CHECK_OPERATE: 'lease:batch_check:operate',
  LEASE_HOTEL_ORDER_VIEW: 'lease:hotel_order:view',
  LEASE_HOTEL_ORDER_OPERATE: 'lease:hotel_order:operate',
} as const;

export type AuthCode = (typeof AUTH_CODES)[keyof typeof AUTH_CODES];
