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
} as const;

export type AuthCode = (typeof AUTH_CODES)[keyof typeof AUTH_CODES];
