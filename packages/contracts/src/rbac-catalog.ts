import { AUTH_CODES } from './auth-codes';

export type QftPermissionGroupKey = 'VIEW' | 'OPERATE' | 'MODIFY_DELETE' | 'WALLET' | 'IOT';

export interface QftPermissionActionNode {
  authCode: string;
  name: string;
  group: QftPermissionGroupKey;
  operType: 'MODULE' | 'MENU' | 'ACTION';
  routePath?: string;
}

export interface QftPermissionSubModuleNode {
  subModuleCode: string;
  subModuleName: string;
  actions: QftPermissionActionNode[];
}

export interface QftPermissionModuleNode {
  moduleCode: string;
  moduleAuthCode: string;
  moduleName: string;
  routePath: string;
  sortOrder: number;
  subModules: QftPermissionSubModuleNode[];
}

export const QFT_PERMISSION_GROUP_LABELS: Record<QftPermissionGroupKey, string> = {
  VIEW: '查看权限',
  OPERATE: '操作权限',
  MODIFY_DELETE: '修改/删除',
  WALLET: '钱包',
  IOT: '智能设备',
};

export const QFT_PERMISSION_MODULES: QftPermissionModuleNode[] = [
  {
    moduleCode: 'home_page_manage',
    moduleAuthCode: AUTH_CODES.MODULE_HOME,
    moduleName: '首页管理',
    routePath: '/dashboard',
    sortOrder: 10,
    subModules: [
      {
        subModuleCode: 'home_dashboard',
        subModuleName: '首页权限',
        actions: [
          { authCode: AUTH_CODES.MODULE_HOME, name: '查看首页工作台与数据看板', group: 'VIEW', operType: 'MODULE', routePath: '/dashboard' },
          { authCode: 'home:dashboard:stats', name: '查看实时统计卡片与公告栏', group: 'VIEW', operType: 'MENU' },
          { authCode: 'home:dashboard:settings', name: '配置首页视图与指标提醒', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'home_wallet',
        subModuleName: '钱包',
        actions: [
          { authCode: 'home:wallet:view', name: '查看企业账户钱包与资金余额', group: 'WALLET', operType: 'MENU' },
          { authCode: 'home:wallet:withdraw', name: '发起钱包提现与分账结算', group: 'WALLET', operType: 'ACTION' },
          { authCode: 'home:wallet:config', name: '管理商户钱包绑定信息', group: 'WALLET', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'lease',
    moduleAuthCode: AUTH_CODES.MODULE_LEASE,
    moduleName: '租赁管理',
    routePath: '/property',
    sortOrder: 20,
    subModules: [
      {
        subModuleCode: 'lease_whole',
        subModuleName: '整租管理',
        actions: [
          { authCode: AUTH_CODES.MODULE_LEASE, name: '进入租赁管理房态主菜单', group: 'VIEW', operType: 'MODULE', routePath: '/property' },
          { authCode: AUTH_CODES.LEASE_HOUSING_VIEW, name: '查看房态与房源明细', group: 'VIEW', operType: 'MENU', routePath: '/property/board' },
          { authCode: AUTH_CODES.WHOLE_LOOK_HOUSING_INFO, name: '查看整租房东信息详情', group: 'VIEW', operType: 'ACTION' },
          { authCode: AUTH_CODES.WHOLE_LOOK_TENANT_INFO, name: '查看整租租客信息详情', group: 'VIEW', operType: 'ACTION' },
          { authCode: AUTH_CODES.LEASE_HOUSING_WRITE, name: '录房与编辑房源信息', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.WHOLE_ADD_HOUSING, name: '整租登记房东/录房', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.WHOLE_HOUSING_TENANT_UPDATE, name: '修改/完善整租房东信息', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.WHOLE_TENANT_UPDATE, name: '修改/完善整租租客信息', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.WHOLE_MODIFY_PHONE, name: '修改整租房东手机号', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.WHOLE_MODIFY_PHONE_TENANT, name: '修改整租租客手机号', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.WHOLE_EDIT_HOUSING_SALEMAN, name: '整租修改与批量转移业务员', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.ADD_WHOLE_BURLER, name: '整租分配/调整管家', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.LEASE_HOUSING_TRANSFER_STORE, name: '门店与分组房源批量转移', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.LEASE_ROOM_REGISTER_DEPOSIT, name: '登记定金锁定房间', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.LEASE_ROOM_STATE_CHANGE, name: '变更房态控制标志(净/配/冻)', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'lease:whole:delete', name: '修改或删除整租房源与房间', group: 'MODIFY_DELETE', operType: 'ACTION' },
          { authCode: AUTH_CODES.IOT_DEVICE_MANAGE, name: '管理绑定智能门锁与水电表', group: 'IOT', operType: 'ACTION', routePath: '/iot' },
        ],
      },
      {
        subModuleCode: 'lease_joint',
        subModuleName: '合租管理',
        actions: [
          { authCode: 'lease:joint:view', name: '查看合租房态与分间信息', group: 'VIEW', operType: 'MENU' },
          { authCode: AUTH_CODES.JOINT_LOOK_HOUSING_INFO, name: '查看合租房东信息详情', group: 'VIEW', operType: 'ACTION' },
          { authCode: AUTH_CODES.JOINT_LOOK_TENANT_INFO, name: '查看合租租客信息详情', group: 'VIEW', operType: 'ACTION' },
          { authCode: 'lease:joint:operate', name: '录入合租分间与调价下定', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.JOINT_ADD_HOUSING, name: '合租登记房东/录房', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.JOINT_HOUSING_TENANT_UPDATE, name: '修改/完善合租房东信息', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.JOINT_TENANT_UPDATE, name: '修改/完善合租租客信息', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.JOINT_MODIFY_PHONE, name: '修改合租房东手机号', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.JOINT_MODIFY_PHONE_TENANT, name: '修改合租租客手机号', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.JOINT_EDIT_HOUSING_SALEMAN, name: '合租修改与批量转移业务员', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.ADD_JOINT_BURLER, name: '合租分配/调整管家', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'lease:joint:modify_delete', name: '修改或删除合租房源与分间', group: 'MODIFY_DELETE', operType: 'ACTION' },
          { authCode: 'lease:joint:iot', name: '操作合租房间智能设备', group: 'IOT', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_focus',
        subModuleName: '集中管理',
        actions: [
          { authCode: 'lease:focus:view', name: '查看集中式公寓楼栋与房态', group: 'VIEW', operType: 'MENU' },
          { authCode: AUTH_CODES.FOCUS_LOOK_HOUSING_INFO, name: '查看集中式项目/房东详情', group: 'VIEW', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_LOOK_TENANT_INFO, name: '查看集中式租客信息详情', group: 'VIEW', operType: 'ACTION' },
          { authCode: 'lease:focus:operate', name: '批量创建集中式房型与调价', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_ADD_HOUSING, name: '集中式登记项目与房东', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_HOUSING_ADD_ROOM, name: '集中式项目分配添加房间', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_HOUSING_TENANT_UPDATE, name: '修改/完善集中式项目房东信息', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_TENANT_UPDATE, name: '修改/完善集中式租客信息', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_MODIFY_PHONE, name: '修改集中式房东手机号', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_MODIFY_TENANT_PHONE, name: '修改集中式租客手机号', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FOCUS_EDIT_HOUSING_SALEMAN, name: '集中式修改与批量转移业务员', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.ADD_FOCUS_BURLER, name: '集中式分配/调整管家', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'lease:focus:modify_delete', name: '修改或删除集中式项目房源', group: 'MODIFY_DELETE', operType: 'ACTION' },
          { authCode: 'lease:focus:iot', name: '操作集中式智能设备', group: 'IOT', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_reserve_housing',
        subModuleName: '储备房源',
        actions: [
          { authCode: 'lease:reserve_housing:view', name: '查看公私盘储备房源', group: 'VIEW', operType: 'MENU' },
          { authCode: 'lease:reserve_housing:operate', name: '录入、跟进与认领储备房源', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.RESERVE_HOUSING_BATCH_SALEMAN, name: '批量转移储备房源业务员', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'lease:reserve_housing:modify_delete', name: '删除或释放储备房源', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_reserve_customer',
        subModuleName: '储备客源',
        actions: [
          { authCode: AUTH_CODES.LEASE_RESERVE_VIEW, name: '查看储备房客源', group: 'VIEW', operType: 'MENU', routePath: '/crm' },
          { authCode: 'lease:reserve_customer:operate', name: '登记客户、写跟进与转签约', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.RESERVE_BACTH_EDITSALESMAN, name: '批量转移储备客源业务员', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'lease:reserve_customer:modify_delete', name: '删除或踢入公海客源', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_patrol',
        subModuleName: '巡房管理',
        actions: [
          { authCode: 'lease:patrol:view', name: '查看巡房记录与计划', group: 'VIEW', operType: 'MENU' },
          { authCode: 'lease:patrol:operate', name: '新增并完成巡房任务', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.PATROL_HOUSE_CHANGE_USER, name: '巡房任务指派与更换巡房人', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'lease:patrol:modify_delete', name: '修改或删除巡房记录', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_workorder',
        subModuleName: '维修保洁',
        actions: [
          { authCode: 'lease:workorder:view', name: '查看维修保洁工单', group: 'VIEW', operType: 'MENU' },
          { authCode: AUTH_CODES.WORKORDER_REPAIR_MANAGE, name: '派单、验收与工单挂账', group: 'OPERATE', operType: 'ACTION', routePath: '/work-orders' },
          { authCode: 'lease:workorder:modify_delete', name: '作废或删除工单记录', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_iot',
        subModuleName: '智能硬件',
        actions: [
          { authCode: 'lease:iot:view', name: '查看智能门锁与水电表读数', group: 'VIEW', operType: 'MENU' },
          { authCode: AUTH_CODES.SMART_DEVICE_UNIFIED_VIEW, name: '进入智能硬件统一管理控制台', group: 'VIEW', operType: 'MENU', routePath: '/iot?tab=unified' },
          { authCode: 'lease:iot:operate', name: '下发密码与远程通断电水', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'lease:iot:modify_delete', name: '解绑硬件设备与调整单价', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_batch_check',
        subModuleName: '批量核验',
        actions: [
          { authCode: AUTH_CODES.LEASE_BATCH_CHECK_VIEW, name: '查看房源批量核验与备案记录', group: 'VIEW', operType: 'MENU', routePath: '/property-verify' },
          { authCode: AUTH_CODES.LEASE_BATCH_CHECK_OPERATE, name: '发起批量核验与提交官方备案', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_hotel_order',
        subModuleName: '酒店订单',
        actions: [
          { authCode: AUTH_CODES.LEASE_HOTEL_ORDER_VIEW, name: '查看日租短租酒店订单', group: 'VIEW', operType: 'MENU', routePath: '/hotel-orders' },
          { authCode: AUTH_CODES.LEASE_HOTEL_ORDER_OPERATE, name: '办理入住、退房结算与下发临时密码', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_decorate_report',
        subModuleName: '装修报表',
        actions: [
          { authCode: AUTH_CODES.DECORATE_REPORT_VIEW, name: '查看房源装修报表与进度明细', group: 'VIEW', operType: 'MENU', routePath: '/decorate-report' },
          { authCode: AUTH_CODES.DECORATE_REPORT_OPERATE, name: '新建/编辑装修计划与提交审核', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.DECORATE_REPORT_AUDIT, name: '装修报表初审、复核与财务入账', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_supplier',
        subModuleName: '供应商',
        actions: [
          { authCode: AUTH_CODES.SUPPLIER_VIEW, name: '查看维修/装修供应商及工人名录', group: 'VIEW', operType: 'MENU', routePath: '/suppliers' },
          { authCode: AUTH_CODES.SUPPLIER_ADD, name: '新增供应商与指派工人', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.SUPPLIER_EDIT, name: '编辑供应商结算账户与资料', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.SUPPLIER_ENABLE, name: '启用或停用供应商与工人', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'lease_asset',
        subModuleName: '资产管理',
        actions: [
          { authCode: AUTH_CODES.ASSET_VIEW, name: '查看房间资产与物品台账', group: 'VIEW', operType: 'MENU', routePath: '/assets' },
          { authCode: AUTH_CODES.ASSET_IMPORT, name: '批量导入房间资产配置', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.ASSET_EXPORT, name: '导出房间资产盘点台账', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.ASSET_DELETE, name: '报废或删除资产台账记录', group: 'MODIFY_DELETE', operType: 'ACTION' },
          { authCode: AUTH_CODES.GOODS_WORK_ORDER_VIEW, name: '查看集中物品增减置换工单报表', group: 'VIEW', operType: 'MENU', routePath: '/assets?tab=goods-orders' },
          { authCode: AUTH_CODES.GOODS_WORK_ORDER_OPERATE, name: '发起与完结物品增配/搬出/置换工单', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.GOODS_WORK_ORDER_EXPORT, name: '导出物品工单报表', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'finance',
    moduleAuthCode: AUTH_CODES.MODULE_FINANCE,
    moduleName: '财务管理',
    routePath: '/finance',
    sortOrder: 30,
    subModules: [
      {
        subModuleCode: 'finance_flow',
        subModuleName: '流水账',
        actions: [
          { authCode: AUTH_CODES.MODULE_FINANCE, name: '进入财务管理中心', group: 'VIEW', operType: 'MODULE', routePath: '/finance' },
          { authCode: AUTH_CODES.FINANCE_FLOW_VIEW, name: '查看实收付资金流水', group: 'VIEW', operType: 'MENU', routePath: '/finance/flows' },
          { authCode: AUTH_CODES.FINANCE_FLOW_AUDIT, name: '流水初审/复核', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FINANCE_FLOW_CASHIER_FINAL, name: '出纳确认与终审', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FINANCE_FLOW_REVERSE, name: '反平账与红冲回退', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'finance_bill',
        subModuleName: '账单',
        actions: [
          { authCode: AUTH_CODES.FINANCE_BILL_VIEW, name: '查看账单与费用明细', group: 'VIEW', operType: 'MENU', routePath: '/finance/bills' },
          { authCode: AUTH_CODES.FINANCE_BILL_CREATE, name: '手工制单与记账', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.FINANCE_BILL_SETTLE, name: '收付款核销平账', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'finance:bill:modify_delete', name: '修改、拆分或作废未结账单', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'finance_plan',
        subModuleName: '收支计划',
        actions: [
          { authCode: 'finance:plan:view', name: '查看周期性收支计划', group: 'VIEW', operType: 'MENU' },
          { authCode: 'finance:plan:operate', name: '新增与调整收支计划', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'finance:plan:modify_delete', name: '删除收支计划', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'finance_arrears',
        subModuleName: '欠款统计',
        actions: [
          { authCode: 'finance:arrears:view', name: '查看欠款统计与账龄明细', group: 'VIEW', operType: 'MENU' },
          { authCode: 'finance:arrears:urge', name: '发起欠款催缴通知与导出', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'finance_payout',
        subModuleName: '代付管理',
        actions: [
          { authCode: 'finance:payout:view', name: '查看代付明细与三方分账单', group: 'VIEW', operType: 'MENU' },
          { authCode: AUTH_CODES.FINANCE_PAYOUT_MANAGE, name: '管理代付批次与出款', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'finance:payout:modify_delete', name: '撤回或取消待处理代付单', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'finance_invoice',
        subModuleName: '开票管理',
        actions: [
          { authCode: 'finance:invoice:view', name: '查看发票申请与开票记录', group: 'VIEW', operType: 'MENU' },
          { authCode: AUTH_CODES.FINANCE_INVOICE_MANAGE, name: '审核并开具电子发票', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'finance:invoice:modify_delete', name: '电子发票红冲作废', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'treaty_contract',
    moduleAuthCode: AUTH_CODES.MODULE_CONTRACT,
    moduleName: '合同管理',
    routePath: '/contracts',
    sortOrder: 40,
    subModules: [
      {
        subModuleCode: 'contract_tenant',
        subModuleName: '租客合同',
        actions: [
          { authCode: AUTH_CODES.MODULE_CONTRACT, name: '进入合同管理模块', group: 'VIEW', operType: 'MODULE', routePath: '/contracts' },
          { authCode: AUTH_CODES.CONTRACT_TREATY_VIEW, name: '查看租客与房东合同', group: 'VIEW', operType: 'MENU', routePath: '/contracts/list' },
          { authCode: AUTH_CODES.CONTRACT_TREATY_CREATE, name: '发起签约与托管合同', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.CONTRACT_TREATY_SIGN, name: '签署与上传合同', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.CONTRACT_TREATY_CHECKOUT, name: '办理退房/转租/换房', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.CONTRACT_ENTERPRISE_MANAGE, name: '管理企业包租合同', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'contract:tenant:modify_delete', name: '作废或删除租客合同', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'contract_landlord',
        subModuleName: '房东合同',
        actions: [
          { authCode: 'contract:landlord:view', name: '查看房东委托/收房合同', group: 'VIEW', operType: 'MENU' },
          { authCode: 'contract:landlord:operate', name: '登记、续签与退租房东合同', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'contract:landlord:modify_delete', name: '作废或删除房东合同', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'approval_center',
    moduleAuthCode: AUTH_CODES.MODULE_APPROVAL,
    moduleName: '审批中心',
    routePath: '/approvals',
    sortOrder: 50,
    subModules: [
      {
        subModuleCode: 'approval_business',
        subModuleName: '业务审批',
        actions: [
          { authCode: AUTH_CODES.MODULE_APPROVAL, name: '进入审批中心菜单', group: 'VIEW', operType: 'MODULE', routePath: '/approvals' },
          { authCode: AUTH_CODES.APPROVAL_BUSINESS_VIEW, name: '查看统一业务审批流', group: 'VIEW', operType: 'MENU', routePath: '/approvals' },
          { authCode: AUTH_CODES.APPROVAL_BUSINESS_DECIDE, name: '审批通过与驳回决策', group: 'OPERATE', operType: 'ACTION' },
          { authCode: AUTH_CODES.APPROVAL_AUDIT_ALERT_ACK, name: '确认财务审计待办', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'approval_reserve',
        subModuleName: '储备审批',
        actions: [
          { authCode: 'approval:reserve:view', name: '查看储备房源上下架审批', group: 'VIEW', operType: 'MENU' },
          { authCode: 'approval:reserve:decide', name: '处理储备房源审批', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'approval_apply',
        subModuleName: '申请管理',
        actions: [
          { authCode: 'approval:apply:view', name: '查看我发起与抄送我的申请', group: 'VIEW', operType: 'MENU' },
          { authCode: 'approval:apply:decide', name: '撤回或催办申请', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'approval_admin',
        subModuleName: '行政审批',
        actions: [
          { authCode: 'approval:admin:view', name: '查看请假/外勤/物品行政审批', group: 'VIEW', operType: 'MENU' },
          { authCode: 'approval:admin:decide', name: '批复行政类审批', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'attendance',
    moduleAuthCode: AUTH_CODES.MODULE_HR,
    moduleName: '人事行政',
    routePath: '/hr',
    sortOrder: 60,
    subModules: [
      {
        subModuleCode: 'hr_staff',
        subModuleName: '人事管理',
        actions: [
          { authCode: AUTH_CODES.MODULE_HR, name: '进入人事行政主菜单', group: 'VIEW', operType: 'MODULE', routePath: '/hr' },
          { authCode: 'hr:staff:view', name: '查看员工档案与在职状态', group: 'VIEW', operType: 'MENU' },
          { authCode: 'hr:staff:operate', name: '办理入职、转正与离职交接', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'hr:staff:modify_delete', name: '编辑与删减人事档案', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'hr_payroll',
        subModuleName: '薪资管理',
        actions: [
          { authCode: 'hr:payroll:view', name: '查看薪酬表与提成明细', group: 'VIEW', operType: 'MENU' },
          { authCode: 'hr:payroll:operate', name: '核算并提交薪酬审批批次', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'hr:payroll:modify_delete', name: '退回或作废薪酬批次', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'hr_attendance',
        subModuleName: '考勤管理',
        actions: [
          { authCode: 'hr:attendance:view', name: '查看打卡明细与月度考勤统计', group: 'VIEW', operType: 'MENU' },
          { authCode: 'hr:attendance:operate', name: '设置考勤班次与打卡补卡', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'hr_duty',
        subModuleName: '工作职责',
        actions: [
          { authCode: 'hr:duty:view', name: '查看岗位工作职责清单', group: 'VIEW', operType: 'MENU' },
          { authCode: 'hr:duty:operate', name: '编辑岗位工作职责', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'hr_outing',
        subModuleName: '出门管理',
        actions: [
          { authCode: 'hr:outing:view', name: '查看外勤出门登记记录', group: 'VIEW', operType: 'MENU' },
          { authCode: 'hr:outing:operate', name: '登记与审批外勤出门', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'hr_warehouse',
        subModuleName: '库房管理',
        actions: [
          { authCode: 'hr:warehouse:view', name: '查看物资库存与资产台账', group: 'VIEW', operType: 'MENU' },
          { authCode: 'hr:warehouse:operate', name: '办理入库、领用与调拨', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'hr:warehouse:modify_delete', name: '调整或核销库存物品', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'weixin_manage',
    moduleAuthCode: AUTH_CODES.MODULE_WECHAT,
    moduleName: '微信管理',
    routePath: '/wechat',
    sortOrder: 70,
    subModules: [
      {
        subModuleCode: 'wechat_repair',
        subModuleName: '微信报修',
        actions: [
          { authCode: AUTH_CODES.MODULE_WECHAT, name: '进入微信生态管理', group: 'VIEW', operType: 'MODULE', routePath: '/wechat' },
          { authCode: 'wechat:repair:view', name: '查看微信租客报修工单', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:repair:operate', name: '受理与转派微信报修', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_complain',
        subModuleName: '微信投诉',
        actions: [
          { authCode: 'wechat:complain:view', name: '查看租客投诉与建议', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:complain:operate', name: '回复并完结投诉工单', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_viewing',
        subModuleName: '预约看房',
        actions: [
          { authCode: 'wechat:viewing:view', name: '查看公众号/小程序预约看房', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:viewing:operate', name: '分配管家跟进看房预约', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_checkout',
        subModuleName: '退房转租',
        actions: [
          { authCode: 'wechat:checkout:view', name: '查看线上退房/转租申请', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:checkout:operate', name: '处理线上退房/转租申请', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_notice',
        subModuleName: '微信公告',
        actions: [
          { authCode: 'wechat:notice:view', name: '查看租客端微信公告', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:notice:operate', name: '发布与置顶微信公告', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'wechat:notice:modify_delete', name: '下架或删除微信公告', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_pay',
        subModuleName: '微信收款',
        actions: [
          { authCode: 'wechat:pay:view', name: '查看微信在线缴费流水', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:pay:operate', name: '核对与推送微信账单收款', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_feedback',
        subModuleName: '房东反馈',
        actions: [
          { authCode: 'wechat:feedback:view', name: '查看业主端反馈记录', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:feedback:operate', name: '处理并回复业主反馈', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_join',
        subModuleName: '房东加盟',
        actions: [
          { authCode: 'wechat:join:view', name: '查看微信业主托管意向', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:join:operate', name: '跟进房东托管意向', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_referral',
        subModuleName: '全民营销',
        actions: [
          { authCode: 'wechat:referral:view', name: '查看老带新推荐明细', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:referral:operate', name: '发放或核销推荐奖励', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'wechat_review',
        subModuleName: '评价管理',
        actions: [
          { authCode: 'wechat:review:view', name: '查看服务评价与满意度评分', group: 'VIEW', operType: 'MENU' },
          { authCode: 'wechat:review:operate', name: '回复租客服务评价', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'workflow_bpm',
    moduleAuthCode: AUTH_CODES.MODULE_WORKFLOW,
    moduleName: '工作流程',
    routePath: '/approvals?view=bpm',
    sortOrder: 80,
    subModules: [
      {
        subModuleCode: 'workflow_bpm_node',
        subModuleName: 'BPM',
        actions: [
          { authCode: AUTH_CODES.MODULE_WORKFLOW, name: '进入工作流程 BPM 模块', group: 'VIEW', operType: 'MODULE' },
          { authCode: 'workflow:bpm:view', name: '查看审批流节点设计器', group: 'VIEW', operType: 'MENU' },
          { authCode: 'workflow:bpm:operate', name: '配置与发布流程模板', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'workflow:bpm:modify_delete', name: '停用或删除流程版本', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'other_service',
    moduleAuthCode: AUTH_CODES.MODULE_MARKETING,
    moduleName: '营销推广',
    routePath: '/marketing',
    sortOrder: 90,
    subModules: [
      {
        subModuleCode: 'marketing_coupon',
        subModuleName: '代金券',
        actions: [
          { authCode: AUTH_CODES.MODULE_MARKETING, name: '进入营销推广模块', group: 'VIEW', operType: 'MODULE', routePath: '/marketing' },
          { authCode: 'marketing:coupon:view', name: '查看优惠券与发放台账', group: 'VIEW', operType: 'MENU' },
          { authCode: 'marketing:coupon:operate', name: '创建与发放租金代金券', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'marketing:coupon:modify_delete', name: '作废或收回代金券', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'marketing_cft',
        subModuleName: '出房通',
        actions: [
          { authCode: 'marketing:cft:view', name: '查看出房通获客渠道状态', group: 'VIEW', operType: 'MENU' },
          { authCode: 'marketing:cft:operate', name: '发布房源至出房通', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'marketing_promo',
        subModuleName: '房源推广',
        actions: [
          { authCode: 'marketing:promo:view', name: '查看全网发房推广效果', group: 'VIEW', operType: 'MENU' },
          { authCode: 'marketing:promo:operate', name: '上下架与刷新推广房源', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'marketing_xianyu',
        subModuleName: '闲鱼租客',
        actions: [
          { authCode: 'marketing:xianyu:view', name: '查看闲鱼租房同步状态', group: 'VIEW', operType: 'MENU' },
          { authCode: 'marketing:xianyu:operate', name: '发布与维护闲鱼房源', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'marketing_wuba',
        subModuleName: '58租客',
        actions: [
          { authCode: 'marketing:wuba:view', name: '查看 58 同城渠道线索', group: 'VIEW', operType: 'MENU' },
          { authCode: 'marketing:wuba:operate', name: '发布与同步 58 房源', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'marketing_wxlisting',
        subModuleName: '微信发房',
        actions: [
          { authCode: 'marketing:wxlisting:view', name: '查看微店挂牌房源列表', group: 'VIEW', operType: 'MENU' },
          { authCode: 'marketing:wxlisting:operate', name: '上下架微店挂牌与生成海报', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'statistics',
    moduleAuthCode: AUTH_CODES.MODULE_STATISTICS,
    moduleName: '统计报表',
    routePath: '/reports',
    sortOrder: 100,
    subModules: [
      {
        subModuleCode: 'stats_performance',
        subModuleName: '业绩报表',
        actions: [
          { authCode: AUTH_CODES.MODULE_STATISTICS, name: '进入统计报表中心', group: 'VIEW', operType: 'MODULE', routePath: '/reports' },
          { authCode: 'stats:performance:view', name: '查看员工业绩与签约排行', group: 'VIEW', operType: 'MENU' },
          { authCode: 'stats:performance:export', name: '导出业绩统计报表', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'stats_finance',
        subModuleName: '财务报表',
        actions: [
          { authCode: 'stats:finance:view', name: '查看现金流与实收实付报表', group: 'VIEW', operType: 'MENU' },
          { authCode: 'stats:finance:export', name: '导出财务分析报表', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'stats_checkout',
        subModuleName: '退房报表',
        actions: [
          { authCode: 'stats:checkout:view', name: '查看退房原因与违约统计', group: 'VIEW', operType: 'MENU' },
          { authCode: 'stats:checkout:export', name: '导出退房分析报表', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'stats_other',
        subModuleName: '其他报表',
        actions: [
          { authCode: 'stats:other:view', name: '查看自定义汇总与能耗报表', group: 'VIEW', operType: 'MENU' },
          { authCode: 'stats:other:export', name: '导出明细台账报表', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'stats_ops',
        subModuleName: '运营统计',
        actions: [
          { authCode: 'stats:ops:view', name: '查看空置率/出租率运营大盘', group: 'VIEW', operType: 'MENU' },
          { authCode: 'stats:ops:export', name: '导出运营看板数据', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
    ],
  },
  {
    moduleCode: 'system_code',
    moduleAuthCode: AUTH_CODES.MODULE_SYSTEM,
    moduleName: '系统设置',
    routePath: '/settings',
    sortOrder: 110,
    subModules: [
      {
        subModuleCode: 'sys_org',
        subModuleName: '店面设置',
        actions: [
          { authCode: AUTH_CODES.MODULE_SYSTEM, name: '进入系统设置中心', group: 'VIEW', operType: 'MODULE', routePath: '/settings' },
          { authCode: AUTH_CODES.SYSTEM_ORG_MANAGE, name: '组织门店与员工管理', group: 'VIEW', operType: 'ACTION', routePath: '/settings/org' },
          { authCode: 'system:org:edit', name: '新增/编辑城市、门店与分组', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_rbac',
        subModuleName: '员工授权',
        actions: [
          { authCode: AUTH_CODES.SYSTEM_RBAC_MANAGE, name: '职位权限与可见范围', group: 'VIEW', operType: 'ACTION', routePath: '/settings/rbac' },
          { authCode: 'system:rbac:edit', name: '新增员工、编辑职位与授权', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'system:rbac:delete', name: '关闭/删除员工与合并删除职位', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_dict',
        subModuleName: '字典设置',
        actions: [
          { authCode: AUTH_CODES.SYSTEM_DICTIONARY_MANAGE, name: '维护系统字典与费用科目', group: 'VIEW', operType: 'ACTION', routePath: '/settings/dictionaries' },
          { authCode: 'system:dictionary:edit', name: '增删改字典选项与科目配置', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_rules',
        subModuleName: '合同设置',
        actions: [
          { authCode: AUTH_CODES.SYSTEM_RULES_MANAGE, name: '配置业务规则与审批策略', group: 'VIEW', operType: 'ACTION', routePath: '/settings/rules' },
          { authCode: 'system:contract_tpl:manage', name: '管理电子合同模板与签章渠道', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_sms',
        subModuleName: '短信设置',
        actions: [
          { authCode: 'system:sms:view', name: '查看短信模板与发送余量', group: 'VIEW', operType: 'MENU' },
          { authCode: 'system:sms:operate', name: '启停短信模板与测试发送', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_wechat',
        subModuleName: '微信设置',
        actions: [
          { authCode: 'system:wechat:view', name: '查看公众号/小程序对接配置', group: 'VIEW', operType: 'MENU' },
          { authCode: 'system:wechat:operate', name: '修改微信消息模板与展示规则', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_recycle',
        subModuleName: '回 收 站',
        actions: [
          { authCode: 'system:recycle:view', name: '查看已删除房源/合同回收站', group: 'VIEW', operType: 'MENU' },
          { authCode: 'system:recycle:restore', name: '还原或彻底清理回收站数据', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_payment',
        subModuleName: '支付设置',
        actions: [
          { authCode: 'system:payment:view', name: '查看收付款通道与费率', group: 'VIEW', operType: 'MENU' },
          { authCode: 'system:payment:operate', name: '配置商户分账与清分参数', group: 'OPERATE', operType: 'ACTION' },
        ],
      },
      {
        subModuleCode: 'sys_blacklist',
        subModuleName: '黑 名 单',
        actions: [
          { authCode: 'system:blacklist:view', name: '查看租客风险黑名单', group: 'VIEW', operType: 'MENU' },
          { authCode: 'system:blacklist:operate', name: '添加黑名单限制人员', group: 'OPERATE', operType: 'ACTION' },
          { authCode: 'system:blacklist:delete', name: '移出黑名单记录', group: 'MODIFY_DELETE', operType: 'ACTION' },
        ],
      },
    ],
  },
];

export const ALL_QFT_ACTION_CODES: string[] = Array.from(
  new Set(
    QFT_PERMISSION_MODULES.flatMap((m) => m.subModules.flatMap((sm) => sm.actions.map((a) => a.authCode))),
  ),
);

export type CoreBizType = 'WHOLE' | 'JOINT' | 'CENTRALIZED';

export const CORE_BIZ_TYPES: ReadonlyArray<{ key: CoreBizType; label: string }> = [
  { key: 'WHOLE', label: '整租核心权限' },
  { key: 'JOINT', label: '合租核心权限' },
  { key: 'CENTRALIZED', label: '集中核心权限' },
];

export interface CoreFieldDef {
  key: string;
  label: string;
}

// 25 Landlord Core Fields aligned 1:1 with live QFT
export const CORE_LANDLORD_FIELDS: CoreFieldDef[] = [
  { key: 'landlordName', label: '房东姓名' },
  { key: 'purchasePrice', label: '收房价格' },
  { key: 'houseDeposit', label: '房屋押金' },
  { key: 'startDate', label: '开始时间' },
  { key: 'expireDate', label: '到期时间' },
  { key: 'contractTerm', label: '合同期限' },
  { key: 'paymentMethod', label: '缴费方式' },
  { key: 'channelSource', label: '渠道来源' },
  { key: 'landlordIdCard', label: '房东证件' },
  { key: 'landlordPhone', label: '联系方式' },
  { key: 'escalationDetail', label: '递增详情' },
  { key: 'bankName', label: '银行名称' },
  { key: 'bankCardNo', label: '银行卡号' },
  { key: 'totalFreeRentPeriod', label: '累计免租期' },
  { key: 'repairPlan', label: '维修方案' },
  { key: 'payeeName', label: '收款姓名' },
  { key: 'propertyOwnerName', label: '产权人' },
  { key: 'propertyOwnerIdType', label: '产权人证件名称' },
  { key: 'propertyOwnerPhone', label: '产权人联系电话' },
  { key: 'propertyLocation', label: '坐落' },
  { key: 'ownershipCertName', label: '权属证明名称' },
  { key: 'ownershipCertNo', label: '权属证明编号' },
  { key: 'parcelRightNo', label: '丘权号' },
  { key: 'entrustAgreementDoc', label: '房源发布委托书/业主合同' },
  { key: 'createdAt', label: '录入时间' },
];

// 26 Tenant Core Fields aligned 1:1 with live QFT
export const CORE_TENANT_FIELDS: CoreFieldDef[] = [
  { key: 'tenantName', label: '租客姓名' },
  { key: 'leasePrice', label: '出房价格' },
  { key: 'tenantDeposit', label: '房屋押金' },
  { key: 'startDate', label: '开始时间' },
  { key: 'endDate', label: '结束时间' },
  { key: 'leaseTerm', label: '租赁期限' },
  { key: 'paymentMethod', label: '缴费方式' },
  { key: 'channelSource', label: '渠道来源' },
  { key: 'idNumber', label: '证件号码' },
  { key: 'tenantPhone', label: '联系方式' },
  { key: 'contractNature', label: '合同性质' },
  { key: 'salesmanName', label: '业务人员' },
  { key: 'assistantName', label: '协助人员' },
  { key: 'creatorName', label: '录入人员' },
  { key: 'otherPhone', label: '其他电话' },
  { key: 'createdAt', label: '录入时间' },
  { key: 'escalationClause', label: '递增约定' },
  { key: 'rentDetail', label: '租金详情' },
  { key: 'tenantAddress', label: '租客地址' },
  { key: 'checkinNature', label: '入住性质' },
  { key: 'bonusDays', label: '赠送天数' },
  { key: 'billReminder', label: '账单提醒' },
  { key: 'paymentInfo', label: '付费信息' },
  { key: 'cohabitants', label: '同住人' },
  { key: 'checkoutOtherTenantId', label: '退房记录中查看他人租客证件' },
  { key: 'checkoutOtherEContract', label: '退房记录中查看他人电子合同' },
];

export const CORE_SELF_BYPASS_RULES: Array<{ key: 'creatorSelfBypass' | 'salesmanSelfBypass' | 'butlerSelfBypass'; label: string }> = [
  { key: 'creatorSelfBypass', label: '录入人是自己的数据（本人录入的数据免于脱敏隐藏）' },
  { key: 'salesmanSelfBypass', label: '业务员是自己的数据（本人跟进/签约的数据免于脱敏隐藏）' },
  { key: 'butlerSelfBypass', label: '管家是自己的数据（本人负责房源/房间的数据免于脱敏隐藏）' },
];

export interface CoreFieldBizMatrix {
  landlordFields: Record<string, boolean>;
  tenantFields: Record<string, boolean>;
  creatorSelfBypass: boolean;
  salesmanSelfBypass: boolean;
  butlerSelfBypass: boolean;
}

export type CoreField3BizMatrix = Record<CoreBizType, CoreFieldBizMatrix>;

const DEFAULT_PROTECTED_LANDLORD = new Set<string>([
  'purchasePrice',
  'houseDeposit',
  'landlordIdCard',
  'landlordPhone',
  'bankCardNo',
  'propertyOwnerPhone',
  'entrustAgreementDoc',
]);

const DEFAULT_PROTECTED_TENANT = new Set<string>([
  'idNumber',
  'tenantPhone',
  'otherPhone',
  'cohabitants',
  'checkoutOtherTenantId',
  'checkoutOtherEContract',
]);

export function buildDefaultBizMatrix(fillMode: 'COMPANY_DEFAULT' | 'ALL_TRUE' | 'ALL_FALSE'): CoreFieldBizMatrix {
  const landlordFields: Record<string, boolean> = {};
  for (const f of CORE_LANDLORD_FIELDS) {
    landlordFields[f.key] =
      fillMode === 'ALL_TRUE' ? true : fillMode === 'ALL_FALSE' ? false : DEFAULT_PROTECTED_LANDLORD.has(f.key);
  }
  const tenantFields: Record<string, boolean> = {};
  for (const f of CORE_TENANT_FIELDS) {
    tenantFields[f.key] =
      fillMode === 'ALL_TRUE' ? true : fillMode === 'ALL_FALSE' ? false : DEFAULT_PROTECTED_TENANT.has(f.key);
  }
  return {
    landlordFields,
    tenantFields,
    creatorSelfBypass: fillMode !== 'ALL_FALSE',
    salesmanSelfBypass: fillMode !== 'ALL_FALSE',
    butlerSelfBypass: fillMode !== 'ALL_FALSE',
  };
}

export function buildDefaultCompanyCoreFieldConfig(): CoreField3BizMatrix {
  return {
    WHOLE: buildDefaultBizMatrix('COMPANY_DEFAULT'),
    JOINT: buildDefaultBizMatrix('COMPANY_DEFAULT'),
    CENTRALIZED: buildDefaultBizMatrix('COMPANY_DEFAULT'),
  };
}

export function buildDefaultPositionCorePermissions(allowAll: boolean): CoreField3BizMatrix {
  const mode = allowAll ? 'ALL_TRUE' : 'ALL_FALSE';
  return {
    WHOLE: buildDefaultBizMatrix(mode),
    JOINT: buildDefaultBizMatrix(mode),
    CENTRALIZED: buildDefaultBizMatrix(mode),
  };
}

export function normalizeCoreField3BizMatrix(
  raw: unknown,
  fallbackMode: 'COMPANY_DEFAULT' | 'ALL_TRUE' | 'ALL_FALSE' = 'ALL_FALSE',
): CoreField3BizMatrix {
  const base =
    fallbackMode === 'COMPANY_DEFAULT'
      ? buildDefaultCompanyCoreFieldConfig()
      : buildDefaultPositionCorePermissions(fallbackMode === 'ALL_TRUE');
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const obj = raw as Partial<Record<CoreBizType, Partial<CoreFieldBizMatrix>>>;
  for (const { key: biz } of CORE_BIZ_TYPES) {
    const slice = obj[biz];
    if (!slice || typeof slice !== 'object') continue;
    if (slice.landlordFields && typeof slice.landlordFields === 'object') {
      for (const f of CORE_LANDLORD_FIELDS) {
        if (typeof slice.landlordFields[f.key] === 'boolean') {
          base[biz].landlordFields[f.key] = slice.landlordFields[f.key]!;
        }
      }
    }
    if (slice.tenantFields && typeof slice.tenantFields === 'object') {
      for (const f of CORE_TENANT_FIELDS) {
        if (typeof slice.tenantFields[f.key] === 'boolean') {
          base[biz].tenantFields[f.key] = slice.tenantFields[f.key]!;
        }
      }
    }
    if (typeof slice.creatorSelfBypass === 'boolean') base[biz].creatorSelfBypass = slice.creatorSelfBypass;
    if (typeof slice.salesmanSelfBypass === 'boolean') base[biz].salesmanSelfBypass = slice.salesmanSelfBypass;
    if (typeof slice.butlerSelfBypass === 'boolean') base[biz].butlerSelfBypass = slice.butlerSelfBypass;
  }
  return base;
}

/**
 * Derive legacy flat `fieldMaskingConfig` keys from QFT's 2-tier 3-biz core permission matrix:
 * If a field is NOT protected at company level in WHOLE/JOINT/CENTRALIZED, or the position allows viewing it in ANY biz type,
 * allow it in legacy `fieldMaskingConfig`.
 */
export function syncLegacyFieldMaskingFromCore(
  positionCore: CoreField3BizMatrix,
  companyCore?: CoreField3BizMatrix,
): Record<string, boolean> {
  const company = companyCore ?? buildDefaultCompanyCoreFieldConfig();
  const canSeeLandlord = (key: string) =>
    CORE_BIZ_TYPES.some(({ key: b }) => !company[b].landlordFields[key] || positionCore[b].landlordFields[key]);
  const canSeeTenant = (key: string) =>
    CORE_BIZ_TYPES.some(({ key: b }) => !company[b].tenantFields[key] || positionCore[b].tenantFields[key]);

  return {
    // Existing 7 keys (unchanged)
    viewHouseJoePrice: canSeeLandlord('purchasePrice'),
    viewHouseDepositMoney: canSeeLandlord('houseDeposit'),
    viewTenantsPhone: canSeeTenant('tenantPhone'),
    viewTenantsName: canSeeTenant('tenantName'),
    viewIdCard: canSeeTenant('idNumber') || canSeeLandlord('landlordIdCard'),
    viewLeasePrice: canSeeTenant('leasePrice'),
    viewTenantsDepositMoney: canSeeTenant('tenantDeposit'),
    // New QFT parity keys
    viewHouseName: canSeeLandlord('landlordName'),
    viewHousePhone: canSeeLandlord('landlordPhone'),
    viewTransferBank: canSeeLandlord('bankName'),
    viewAccountNumber: canSeeLandlord('bankCardNo'),
    viewTransferAccounts: canSeeLandlord('payeeName'),
    viewTenantsHelperName: canSeeTenant('assistantName'),
    viewTenantsSalesmanName: canSeeTenant('salesmanName'),
    viewTenantsOtherPhone: canSeeTenant('otherPhone'),
    viewIdAddress: canSeeTenant('tenantAddress'),
    viewPayInfo: canSeeTenant('paymentInfo'),
    viewCohabit: canSeeTenant('cohabitants'),
    viewTenantsChannelDicName: canSeeTenant('channelSource'),
    viewTenantsContractNature: canSeeTenant('contractNature'),
    viewLeaseStarttime: canSeeTenant('startDate'),
    viewLeaseEndtime: canSeeTenant('endDate'),
    viewGiveDays: canSeeTenant('bonusDays'),
  };
}

export interface QftRoleTemplate {
  templateCode: 'SALES' | 'FINANCE' | 'MANAGER';
  templateName: string;
  description: string;
  dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
  viewHousingDataMode: 1 | 2 | 3;
  authCodes: string[];
  corePreset: 'SALES' | 'FINANCE' | 'MANAGER';
}

export const QFT_ROLE_TEMPLATES: QftRoleTemplate[] = [
  {
    templateCode: 'SALES',
    templateName: '业务员',
    description: '标准门店管家/业务员模板：可看房态、登记定金、签约带看、查看自身账单，核心低价与敏感证件受保护',
    dataRange: 'STORE',
    viewHousingDataMode: 2,
    corePreset: 'SALES',
    authCodes: [
      AUTH_CODES.MODULE_HOME,
      'home:dashboard:stats',
      AUTH_CODES.MODULE_LEASE,
      AUTH_CODES.LEASE_HOUSING_VIEW,
      AUTH_CODES.LEASE_HOUSING_WRITE,
      AUTH_CODES.WHOLE_ADD_HOUSING,
      AUTH_CODES.JOINT_ADD_HOUSING,
      AUTH_CODES.FOCUS_ADD_HOUSING,
      AUTH_CODES.WHOLE_TENANT_UPDATE,
      AUTH_CODES.JOINT_TENANT_UPDATE,
      AUTH_CODES.FOCUS_TENANT_UPDATE,
      AUTH_CODES.WHOLE_LOOK_HOUSING_INFO,
      AUTH_CODES.JOINT_LOOK_HOUSING_INFO,
      AUTH_CODES.FOCUS_LOOK_HOUSING_INFO,
      AUTH_CODES.WHOLE_LOOK_TENANT_INFO,
      AUTH_CODES.JOINT_LOOK_TENANT_INFO,
      AUTH_CODES.FOCUS_LOOK_TENANT_INFO,
      AUTH_CODES.LEASE_ROOM_REGISTER_DEPOSIT,
      AUTH_CODES.LEASE_ROOM_STATE_CHANGE,
      'lease:joint:view',
      'lease:joint:operate',
      'lease:focus:view',
      'lease:focus:operate',
      'lease:reserve_housing:view',
      'lease:reserve_housing:operate',
      AUTH_CODES.LEASE_RESERVE_VIEW,
      'lease:reserve_customer:operate',
      'lease:patrol:view',
      'lease:patrol:operate',
      'lease:workorder:view',
      AUTH_CODES.WORKORDER_REPAIR_MANAGE,
      AUTH_CODES.DECORATE_REPORT_VIEW,
      AUTH_CODES.SUPPLIER_VIEW,
      AUTH_CODES.ASSET_VIEW,
      AUTH_CODES.GOODS_WORK_ORDER_VIEW,
      AUTH_CODES.LEASE_BATCH_CHECK_VIEW,
      AUTH_CODES.LEASE_HOTEL_ORDER_VIEW,
      AUTH_CODES.SMART_DEVICE_UNIFIED_VIEW,
      AUTH_CODES.MODULE_CONTRACT,
      AUTH_CODES.CONTRACT_TREATY_VIEW,
      AUTH_CODES.CONTRACT_TREATY_CREATE,
      AUTH_CODES.CONTRACT_TREATY_SIGN,
      'contract:landlord:view',
      AUTH_CODES.FINANCE_BILL_VIEW,
      AUTH_CODES.MODULE_WECHAT,
      'wechat:viewing:view',
      'wechat:viewing:operate',
      'wechat:repair:view',
    ],
  },
  {
    templateCode: 'FINANCE',
    templateName: '财务',
    description: '财务出纳与审核专员模板：全公司账单、实收付流水审核/出纳终审、代付开票与财务统计报表',
    dataRange: 'COMPANY',
    viewHousingDataMode: 1,
    corePreset: 'FINANCE',
    authCodes: [
      AUTH_CODES.MODULE_HOME,
      'home:dashboard:stats',
      'home:wallet:view',
      'home:wallet:withdraw',
      AUTH_CODES.MODULE_FINANCE,
      AUTH_CODES.FINANCE_FLOW_VIEW,
      AUTH_CODES.FINANCE_FLOW_AUDIT,
      AUTH_CODES.FINANCE_FLOW_CASHIER_FINAL,
      AUTH_CODES.FINANCE_FLOW_REVERSE,
      AUTH_CODES.FINANCE_BILL_VIEW,
      AUTH_CODES.FINANCE_BILL_CREATE,
      AUTH_CODES.FINANCE_BILL_SETTLE,
      'finance:bill:modify_delete',
      'finance:plan:view',
      'finance:plan:operate',
      'finance:arrears:view',
      'finance:arrears:urge',
      'finance:payout:view',
      AUTH_CODES.FINANCE_PAYOUT_MANAGE,
      'finance:invoice:view',
      AUTH_CODES.FINANCE_INVOICE_MANAGE,
      AUTH_CODES.MODULE_CONTRACT,
      AUTH_CODES.CONTRACT_TREATY_VIEW,
      'contract:landlord:view',
      AUTH_CODES.MODULE_APPROVAL,
      AUTH_CODES.APPROVAL_BUSINESS_VIEW,
      AUTH_CODES.APPROVAL_BUSINESS_DECIDE,
      AUTH_CODES.APPROVAL_AUDIT_ALERT_ACK,
      AUTH_CODES.MODULE_STATISTICS,
      'stats:finance:view',
      'stats:finance:export',
      'stats:performance:view',
      'stats:checkout:view',
    ],
  },
  {
    templateCode: 'MANAGER',
    templateName: '经理或店长',
    description: '门店店长/区域经理模板：可管理全店房源/合同/审批/考勤/业绩报表及核心底价字段',
    dataRange: 'STORE',
    viewHousingDataMode: 1,
    corePreset: 'MANAGER',
    authCodes: ALL_QFT_ACTION_CODES.filter(
      (c) => !['system:rbac:delete', 'finance:flow:reverse'].includes(c),
    ),
  },
];
