-- ============================================================================
-- mengine-rental: Clean-Room Reference Seed Data & Tenant Initializer
-- Idempotent seed covering:
--   1. Platform 10-module RBAC Permission Catalog (platform_permission_catalog)
--   2. Platform 32-Vendor IoT Brand Registry (platform_iot_brands, zero credentials)
--   3. Tenant Bootstrap Procedure seed_company_defaults(p_company_id uuid)
--      initializing the 7 Dictionary Categories / 29 dict_codes,
--      7 Fee Subject Groups (121, 104, 57, 56, 122, 38, 102),
--      default BusinessRuleConfig policies, and SuperAdmin Role + 16-flag policy.
-- ============================================================================

-- 1. Platform Permission Catalog (Global 11-Module QFT Tree, Idempotent)
INSERT INTO "platform_permission_catalog" ("module_code", "auth_code", "name", "oper_type", "route_path", "sort_order")
VALUES
  -- 11 Top-Level Modules
  ('home_page_manage', 'home_page_manage', '首页管理',   'MODULE', '/dashboard', 10),
  ('lease',            'lease',            '租赁管理',   'MODULE', '/property', 20),
  ('finance',          'finance',          '财务管理',   'MODULE', '/finance', 30),
  ('treaty_contract',  'treaty_contract',  '合同管理',   'MODULE', '/contracts', 40),
  ('approval_center',  'approval_center',  '审批中心',   'MODULE', '/approvals', 50),
  ('attendance',       'attendance',       '人事行政',   'MODULE', '/hr', 60),
  ('weixin_manage',    'weixin_manage',    '微信管理',   'MODULE', '/wechat', 70),
  ('workflow_bpm',     'workflow_bpm',     '工作流程',   'MODULE', '/approvals?view=bpm', 80),
  ('other_service',    'other_service',    '营销推广',   'MODULE', '/marketing', 90),
  ('statistics',       'statistics',       '统计报表',   'MODULE', '/reports', 100),
  ('system_code',      'system_code',      '系统设置',   'MODULE', '/settings', 110),

  -- 首页管理
  ('home_page_manage', 'home:dashboard:stats',    '查看实时统计卡片与公告栏', 'MENU',   '/dashboard', 11),
  ('home_page_manage', 'home:dashboard:settings', '配置首页视图与指标提醒',   'ACTION', NULL, 12),
  ('home_page_manage', 'home:wallet:view',        '查看企业账户钱包与资金余额', 'MENU', NULL, 13),
  ('home_page_manage', 'home:wallet:withdraw',    '发起钱包提现与分账结算',   'ACTION', NULL, 14),
  ('home_page_manage', 'home:wallet:config',      '管理商户钱包绑定信息',     'ACTION', NULL, 15),

  -- 租赁管理
  ('lease', 'lease:housing:view',            '查看房态与房源明细',           'MENU',   '/property/board', 21),
  ('lease', 'lease:housing:write',           '录房与编辑房源信息',           'ACTION', NULL, 22),
  ('lease', 'lease:room:register_deposit',   '登记定金锁定房间',             'ACTION', NULL, 23),
  ('lease', 'lease:room:state_change',       '变更房态控制标志(净/配/冻)',   'ACTION', NULL, 24),
  ('lease', 'lease:whole:delete',            '修改或删除整租房源与房间',     'ACTION', NULL, 25),
  ('lease', 'iot:device:manage',             '管理绑定智能门锁与水电表',     'ACTION', '/iot', 26),
  ('lease', 'lease:joint:view',              '查看合租房态与分间信息',       'MENU',   NULL, 27),
  ('lease', 'lease:joint:operate',           '录入合租分间与调价下定',       'ACTION', NULL, 28),
  ('lease', 'lease:joint:modify_delete',     '修改或删除合租房源与分间',     'ACTION', NULL, 29),
  ('lease', 'lease:joint:iot',               '操作合租房间智能设备',         'ACTION', NULL, 30),
  ('lease', 'lease:focus:view',              '查看集中式公寓楼栋与房态',     'MENU',   NULL, 31),
  ('lease', 'lease:focus:operate',           '批量创建集中式房型与调价',     'ACTION', NULL, 32),
  ('lease', 'lease:focus:modify_delete',     '修改或删除集中式项目房源',     'ACTION', NULL, 33),
  ('lease', 'lease:focus:iot',               '操作集中式智能设备',           'ACTION', NULL, 34),
  ('lease', 'lease:reserve_housing:view',    '查看公私盘储备房源',           'MENU',   NULL, 35),
  ('lease', 'lease:reserve_housing:operate', '录入、跟进与认领储备房源',     'ACTION', NULL, 36),
  ('lease', 'lease:reserve_housing:modify_delete', '删除或释放储备房源',     'ACTION', NULL, 37),
  ('lease', 'lease:reserve:view',            '查看储备房客源',               'MENU',   '/crm', 38),
  ('lease', 'lease:reserve_customer:operate','登记客户、写跟进与转签约',     'ACTION', NULL, 39),
  ('lease', 'lease:reserve_customer:modify_delete', '删除或踢入公海客源',    'ACTION', NULL, 40),
  ('lease', 'lease:patrol:view',             '查看巡房记录与计划',           'MENU',   NULL, 41),
  ('lease', 'lease:patrol:operate',          '新增并完成巡房任务',           'ACTION', NULL, 42),
  ('lease', 'lease:patrol:modify_delete',    '修改或删除巡房记录',           'ACTION', NULL, 43),
  ('lease', 'lease:workorder:view',          '查看维修保洁工单',             'MENU',   NULL, 44),
  ('lease', 'workorder:repair:manage',       '派单、验收与工单挂账',         'ACTION', '/work-orders', 45),
  ('lease', 'lease:workorder:modify_delete', '作废或删除工单记录',           'ACTION', NULL, 46),
  ('lease', 'lease:iot:view',                '查看智能门锁与水电表读数',     'MENU',   NULL, 47),
  ('lease', 'lease:iot:operate',             '下发密码与远程通断电水',       'ACTION', NULL, 48),
  ('lease', 'lease:iot:modify_delete',       '解绑硬件设备与调整单价',       'ACTION', NULL, 49),

  -- 财务管理
  ('finance', 'finance:flow:view',           '查看实收付资金流水',           'MENU',   '/finance/flows', 51),
  ('finance', 'finance:flow:audit',          '流水初审/复核',                'ACTION', NULL, 52),
  ('finance', 'finance:flow:cashier_final',  '出纳确认与终审',               'ACTION', NULL, 53),
  ('finance', 'finance:flow:reverse',        '反平账与红冲回退',             'ACTION', NULL, 54),
  ('finance', 'finance:bill:view',           '查看账单与费用明细',           'MENU',   '/finance/bills', 55),
  ('finance', 'finance:bill:create',         '手工制单与记账',               'ACTION', NULL, 56),
  ('finance', 'finance:bill:settle',         '收付款核销平账',               'ACTION', NULL, 57),
  ('finance', 'finance:bill:modify_delete',  '修改、拆分或作废未结账单',     'ACTION', NULL, 58),
  ('finance', 'finance:plan:view',           '查看周期性收支计划',           'MENU',   NULL, 59),
  ('finance', 'finance:plan:operate',        '新增与调整收支计划',           'ACTION', NULL, 60),
  ('finance', 'finance:plan:modify_delete',  '删除收支计划',                 'ACTION', NULL, 61),
  ('finance', 'finance:arrears:view',        '查看欠款统计与账龄明细',       'MENU',   NULL, 62),
  ('finance', 'finance:arrears:urge',        '发起欠款催缴通知与导出',       'ACTION', NULL, 63),
  ('finance', 'finance:payout:view',         '查看代付明细与三方分账单',     'MENU',   NULL, 64),
  ('finance', 'finance:payout:manage',       '管理代付批次与出款',           'ACTION', NULL, 65),
  ('finance', 'finance:payout:modify_delete','撤回或取消待处理代付单',       'ACTION', NULL, 66),
  ('finance', 'finance:invoice:view',        '查看发票申请与开票记录',       'MENU',   NULL, 67),
  ('finance', 'finance:invoice:manage',      '审核并开具电子发票',           'ACTION', NULL, 68),
  ('finance', 'finance:invoice:modify_delete','电子发票红冲作废',            'ACTION', NULL, 69),

  -- 合同管理
  ('treaty_contract', 'contract:treaty:view',          '查看租客与房东合同',   'MENU',   '/contracts/list', 71),
  ('treaty_contract', 'contract:treaty:create',        '发起签约与托管合同',   'ACTION', NULL, 72),
  ('treaty_contract', 'contract:treaty:sign',          '签署与上传合同',       'ACTION', NULL, 73),
  ('treaty_contract', 'contract:treaty:checkout',      '办理退房/转租/换房',   'ACTION', NULL, 74),
  ('treaty_contract', 'contract:enterprise:manage',    '管理企业包租合同',     'ACTION', NULL, 75),
  ('treaty_contract', 'contract:tenant:modify_delete', '作废或删除租客合同',   'ACTION', NULL, 76),
  ('treaty_contract', 'contract:landlord:view',        '查看房东委托/收房合同', 'MENU',  NULL, 77),
  ('treaty_contract', 'contract:landlord:operate',     '登记、续签与退租房东合同', 'ACTION', NULL, 78),
  ('treaty_contract', 'contract:landlord:modify_delete','作废或删除房东合同',  'ACTION', NULL, 79),

  -- 审批中心
  ('approval_center', 'approval:business:view',  '查看统一业务审批流',         'MENU',   '/approvals', 81),
  ('approval_center', 'approval:business:decide','审批通过与驳回决策',         'ACTION', NULL, 82),
  ('approval_center', 'approval:audit_alert:ack','确认财务审计待办',           'ACTION', NULL, 83),
  ('approval_center', 'approval:reserve:view',   '查看储备房源上下架审批',     'MENU',   NULL, 84),
  ('approval_center', 'approval:reserve:decide', '处理储备房源审批',           'ACTION', NULL, 85),
  ('approval_center', 'approval:apply:view',     '查看我发起与抄送我的申请',   'MENU',   NULL, 86),
  ('approval_center', 'approval:apply:decide',   '撤回或催办申请',             'ACTION', NULL, 87),
  ('approval_center', 'approval:admin:view',     '查看请假/外勤/物品行政审批', 'MENU',   NULL, 88),
  ('approval_center', 'approval:admin:decide',   '批复行政类审批',             'ACTION', NULL, 89),

  -- 人事行政
  ('attendance', 'hr:staff:view',            '查看员工档案与在职状态',       'MENU',   NULL, 91),
  ('attendance', 'hr:staff:operate',         '办理入职、转正与离职交接',     'ACTION', NULL, 92),
  ('attendance', 'hr:staff:modify_delete',   '编辑与删减人事档案',           'ACTION', NULL, 93),
  ('attendance', 'hr:payroll:view',          '查看薪酬表与提成明细',         'MENU',   NULL, 94),
  ('attendance', 'hr:payroll:operate',       '核算并提交薪酬审批批次',       'ACTION', NULL, 95),
  ('attendance', 'hr:payroll:modify_delete', '退回或作废薪酬批次',           'ACTION', NULL, 96),
  ('attendance', 'hr:attendance:view',       '查看打卡明细与月度考勤统计',   'MENU',   NULL, 97),
  ('attendance', 'hr:attendance:operate',    '设置考勤班次与打卡补卡',       'ACTION', NULL, 98),
  ('attendance', 'hr:duty:view',             '查看岗位工作职责清单',         'MENU',   NULL, 99),
  ('attendance', 'hr:duty:operate',          '编辑岗位工作职责',             'ACTION', NULL, 100),
  ('attendance', 'hr:outing:view',           '查看外勤出门登记记录',         'MENU',   NULL, 101),
  ('attendance', 'hr:outing:operate',        '登记与审批外勤出门',           'ACTION', NULL, 102),
  ('attendance', 'hr:warehouse:view',        '查看物资库存与资产台账',       'MENU',   NULL, 103),
  ('attendance', 'hr:warehouse:operate',     '办理入库、领用与调拨',         'ACTION', NULL, 104),
  ('attendance', 'hr:warehouse:modify_delete','调整或核销库存物品',          'ACTION', NULL, 105),

  -- 微信管理
  ('weixin_manage', 'wechat:repair:view',          '查看微信租客报修工单',     'MENU',   NULL, 111),
  ('weixin_manage', 'wechat:repair:operate',       '受理与转派微信报修',       'ACTION', NULL, 112),
  ('weixin_manage', 'wechat:complain:view',        '查看租客投诉与建议',       'MENU',   NULL, 113),
  ('weixin_manage', 'wechat:complain:operate',     '回复并完结投诉工单',       'ACTION', NULL, 114),
  ('weixin_manage', 'wechat:viewing:view',         '查看公众号/小程序预约看房','MENU',   NULL, 115),
  ('weixin_manage', 'wechat:viewing:operate',      '分配管家跟进看房预约',     'ACTION', NULL, 116),
  ('weixin_manage', 'wechat:checkout:view',        '查看线上退房/转租申请',    'MENU',   NULL, 117),
  ('weixin_manage', 'wechat:checkout:operate',     '处理线上退房/转租申请',    'ACTION', NULL, 118),
  ('weixin_manage', 'wechat:notice:view',          '查看租客端微信公告',       'MENU',   NULL, 119),
  ('weixin_manage', 'wechat:notice:operate',       '发布与置顶微信公告',       'ACTION', NULL, 120),
  ('weixin_manage', 'wechat:notice:modify_delete', '下架或删除微信公告',       'ACTION', NULL, 121),
  ('weixin_manage', 'wechat:pay:view',             '查看微信在线缴费流水',     'MENU',   NULL, 122),
  ('weixin_manage', 'wechat:pay:operate',          '核对与推送微信账单收款',   'ACTION', NULL, 123),
  ('weixin_manage', 'wechat:feedback:view',        '查看业主端反馈记录',       'MENU',   NULL, 124),
  ('weixin_manage', 'wechat:feedback:operate',     '处理并回复业主反馈',       'ACTION', NULL, 125),
  ('weixin_manage', 'wechat:join:view',            '查看微信业主托管意向',     'MENU',   NULL, 126),
  ('weixin_manage', 'wechat:join:operate',         '跟进房东托管意向',         'ACTION', NULL, 127),
  ('weixin_manage', 'wechat:referral:view',        '查看老带新推荐明细',       'MENU',   NULL, 128),
  ('weixin_manage', 'wechat:referral:operate',     '发放或核销推荐奖励',       'ACTION', NULL, 129),
  ('weixin_manage', 'wechat:review:view',          '查看服务评价与满意度评分', 'MENU',   NULL, 130),
  ('weixin_manage', 'wechat:review:operate',       '回复租客服务评价',         'ACTION', NULL, 131),

  -- 工作流程 BPM
  ('workflow_bpm', 'workflow:bpm:view',          '查看审批流节点设计器',       'MENU',   NULL, 141),
  ('workflow_bpm', 'workflow:bpm:operate',       '配置与发布流程模板',         'ACTION', NULL, 142),
  ('workflow_bpm', 'workflow:bpm:modify_delete', '停用或删除流程版本',         'ACTION', NULL, 143),

  -- 营销推广
  ('other_service', 'marketing:coupon:view',          '查看优惠券与发放台账',   'MENU',   NULL, 151),
  ('other_service', 'marketing:coupon:operate',       '创建与发放租金代金券',   'ACTION', NULL, 152),
  ('other_service', 'marketing:coupon:modify_delete', '作废或收回代金券',       'ACTION', NULL, 153),
  ('other_service', 'marketing:cft:view',             '查看出房通获客渠道状态', 'MENU',   NULL, 154),
  ('other_service', 'marketing:cft:operate',          '发布房源至出房通',       'ACTION', NULL, 155),
  ('other_service', 'marketing:promo:view',           '查看全网发房推广效果',   'MENU',   NULL, 156),
  ('other_service', 'marketing:promo:operate',        '上下架与刷新推广房源',   'ACTION', NULL, 157),
  ('other_service', 'marketing:xianyu:view',          '查看闲鱼租房同步状态',   'MENU',   NULL, 158),
  ('other_service', 'marketing:xianyu:operate',       '发布与维护闲鱼房源',     'ACTION', NULL, 159),
  ('other_service', 'marketing:wuba:view',            '查看 58 同城渠道线索',   'MENU',   NULL, 160),
  ('other_service', 'marketing:wuba:operate',         '发布与同步 58 房源',     'ACTION', NULL, 161),
  ('other_service', 'marketing:wxlisting:view',       '查看微店挂牌房源列表',   'MENU',   NULL, 162),
  ('other_service', 'marketing:wxlisting:operate',    '上下架微店挂牌与生成海报','ACTION', NULL, 163),

  -- 统计报表
  ('statistics', 'stats:performance:view',   '查看员工业绩与签约排行',       'MENU',   NULL, 171),
  ('statistics', 'stats:performance:export', '导出业绩统计报表',             'ACTION', NULL, 172),
  ('statistics', 'stats:finance:view',       '查看现金流与实收实付报表',     'MENU',   NULL, 173),
  ('statistics', 'stats:finance:export',     '导出财务分析报表',             'ACTION', NULL, 174),
  ('statistics', 'stats:checkout:view',      '查看退房原因与违约统计',       'MENU',   NULL, 175),
  ('statistics', 'stats:checkout:export',    '导出退房分析报表',             'ACTION', NULL, 176),
  ('statistics', 'stats:other:view',         '查看自定义汇总与能耗报表',     'MENU',   NULL, 177),
  ('statistics', 'stats:other:export',       '导出明细台账报表',             'ACTION', NULL, 178),
  ('statistics', 'stats:ops:view',           '查看空置率/出租率运营大盘',    'MENU',   NULL, 179),
  ('statistics', 'stats:ops:export',         '导出运营看板数据',             'ACTION', NULL, 180),

  -- 系统设置
  ('system_code', 'system:org:manage',          '组织门店与员工管理',           'ACTION', '/settings/org', 191),
  ('system_code', 'system:org:edit',            '新增/编辑城市、门店与分组',    'ACTION', NULL, 192),
  ('system_code', 'system:rbac:manage',         '职位权限与可见范围',           'ACTION', '/settings/rbac', 193),
  ('system_code', 'system:rbac:edit',           '新增员工、编辑职位与授权',     'ACTION', NULL, 194),
  ('system_code', 'system:rbac:delete',         '关闭/删除员工与合并删除职位',  'ACTION', NULL, 195),
  ('system_code', 'system:dictionary:manage',   '维护系统字典与费用科目',       'ACTION', '/settings/dictionaries', 196),
  ('system_code', 'system:dictionary:edit',     '增删改字典选项与科目配置',     'ACTION', NULL, 197),
  ('system_code', 'system:rules:manage',        '配置业务规则与审批策略',       'ACTION', '/settings/rules', 198),
  ('system_code', 'system:contract_tpl:manage', '管理电子合同模板与签章渠道',   'ACTION', NULL, 199),
  ('system_code', 'system:sms:view',            '查看短信模板与发送余量',       'MENU',   NULL, 200),
  ('system_code', 'system:sms:operate',         '启停短信模板与测试发送',       'ACTION', NULL, 201),
  ('system_code', 'system:wechat:view',         '查看公众号/小程序对接配置',    'MENU',   NULL, 202),
  ('system_code', 'system:wechat:operate',      '修改微信消息模板与展示规则',   'ACTION', NULL, 203),
  ('system_code', 'system:recycle:view',        '查看已删除房源/合同回收站',    'MENU',   NULL, 204),
  ('system_code', 'system:recycle:restore',     '还原或彻底清理回收站数据',     'ACTION', NULL, 205),
  ('system_code', 'system:payment:view',        '查看收付款通道与费率',         'MENU',   NULL, 206),
  ('system_code', 'system:payment:operate',     '配置商户分账与清分参数',       'ACTION', NULL, 207),
  ('system_code', 'system:blacklist:view',      '查看租客风险黑名单',           'MENU',   NULL, 208),
  ('system_code', 'system:blacklist:operate',   '添加黑名单限制人员',           'ACTION', NULL, 209),
  ('system_code', 'system:blacklist:delete',    '移出黑名单记录',               'ACTION', NULL, 210)
ON CONFLICT ("auth_code") DO UPDATE SET
  "module_code" = EXCLUDED."module_code",
  "name" = EXCLUDED."name",
  "oper_type" = EXCLUDED."oper_type",
  "route_path" = EXCLUDED."route_path",
  "sort_order" = EXCLUDED."sort_order",
  "is_active" = true;

-- 2. Platform 32-Vendor IoT Brand Catalog (Global Public Metadata, Zero Credentials)
INSERT INTO "platform_iot_brands" ("brand_no", "brand_name", "adapter_key", "supported_device_types")
VALUES
  ('10001', '云丁 (Yunding)',       'yunding',       '["SMART_LOCK","ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10002', '超仪 (Chaoyi)',        'chaoyi',        '["ELECTRICITY_METER","COLD_WATER_METER","HOT_WATER_METER"]'::jsonb),
  ('10003', '智房电水表 (Zhifang)', 'zhifang_meter', '["ELECTRICITY_METER","COLD_WATER_METER","HOT_WATER_METER"]'::jsonb),
  ('10004', '科技侠 (Sciener)',     'sciener',       '["SMART_LOCK"]'::jsonb),
  ('10005', '蜂电 (Fengdian)',      'fengdian',      '["ELECTRICITY_METER"]'::jsonb),
  ('10006', '智房门锁 (Zhifang)',   'zhifang_lock',  '["SMART_LOCK"]'::jsonb),
  ('10007', '领虎 (Linghu)',        'linghu',        '["SMART_LOCK"]'::jsonb),
  ('10012', '创佳门锁 (Chuangjia)', 'chuangjia',     '["SMART_LOCK"]'::jsonb),
  ('10013', '辰域 (Chenyu)',        'chenyu',        '["ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10015', '智房新版 (ZhifangV2)', 'zhifang_v2',    '["ELECTRICITY_METER","COLD_WATER_METER","HOT_WATER_METER"]'::jsonb),
  ('10016', '慧享佳 (Huixiangjia)', 'huixiangjia',   '["SMART_LOCK"]'::jsonb),
  ('10017', '宜管家 (Yiguanjia)',   'yiguanjia',     '["SMART_LOCK","ELECTRICITY_METER"]'::jsonb),
  ('10018', '集社 (Jishe)',         'jishe',         '["ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10019', '乐开 (Lekai)',         'lekai',         '["SMART_LOCK"]'::jsonb),
  ('10020', '凯迪仕 (Kaadas)',      'kaadas',        '["SMART_LOCK"]'::jsonb),
  ('10024', '科德 (Kede)',          'kede',          '["ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10025', '全民认证',             'quanmin',       '["SMART_LOCK"]'::jsonb),
  ('10028', '久婵物联 (Jiuchan)',   'jiuchan',       '["ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10030', '智房网关 (Gateway)',   'zhifang_gw',    '["GATEWAY_COLLECTOR"]'::jsonb),
  ('10039', '小之物联 (Xiaozhi)',   'xiaozhi',       '["ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10042', '合众致达',             'hezhong',       '["ELECTRICITY_METER"]'::jsonb),
  ('10043', '汉光 (Hanguang)',      'hanguang',      '["ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10044', '雷优 (Leiyou)',        'leiyou',        '["SMART_LOCK"]'::jsonb),
  ('10045', '威流 (Weiliu)',        'weiliu',        '["COLD_WATER_METER","HOT_WATER_METER"]'::jsonb),
  ('10046', '若禅 (Ruochan)',       'ruochan',       '["ELECTRICITY_METER"]'::jsonb),
  ('10047', '安科瑞 (Acrel)',       'acrel',         '["ELECTRICITY_METER","COLD_WATER_METER","GATEWAY_COLLECTOR"]'::jsonb),
  ('10048', '亿玛 (Yima)',          'yima',          '["ELECTRICITY_METER"]'::jsonb),
  ('10049', '杨格 (YGS)',           'ygs',           '["SMART_LOCK"]'::jsonb),
  ('10052', '城山 (Chengshan)',     'chengshan',     '["ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10053', '华立 (Holley)',        'holley',        '["ELECTRICITY_METER","GAS_METER"]'::jsonb),
  ('10054', '蛋贝 (Danbei)',        'danbei',        '["SMART_LOCK","ELECTRICITY_METER","COLD_WATER_METER"]'::jsonb),
  ('10055', '果加 (Gojia)',         'gojia',         '["SMART_LOCK"]'::jsonb)
ON CONFLICT ("brand_no") DO NOTHING;

-- 3. Per-Tenant Bootstrap Function (run inside tenant onboarding transaction)
-- Expects app.current_company_id = p_company_id if executed under mengine_app.
CREATE OR REPLACE FUNCTION seed_company_defaults(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_cat_landlord uuid;
  v_cat_tenant   uuid;
  v_cat_lease    uuid;
  v_cat_finance  uuid;
  v_cat_repair   uuid;
  v_cat_wechat   uuid;
  v_cat_other    uuid;
  v_admin_pos_id uuid;
BEGIN
  -- 3.1 Seven Top Dictionary Categories
  INSERT INTO "sys_dictionary_categories" ("company_id", "category_code", "category_name", "sort_order")
  VALUES
    (p_company_id, 'landlord', '房东字典', 10),
    (p_company_id, 'tenant',   '租客字典', 20),
    (p_company_id, 'lease',    '租赁字典', 30),
    (p_company_id, 'finance',  '财务字典', 40),
    (p_company_id, 'repair',   '维修保洁', 50),
    (p_company_id, 'wechat',   '微信字典', 60),
    (p_company_id, 'other',    '其它字典', 70)
  ON CONFLICT ("company_id", "category_code") DO NOTHING;

  SELECT "id" INTO v_cat_landlord FROM "sys_dictionary_categories" WHERE "company_id" = p_company_id AND "category_code" = 'landlord';
  SELECT "id" INTO v_cat_tenant   FROM "sys_dictionary_categories" WHERE "company_id" = p_company_id AND "category_code" = 'tenant';
  SELECT "id" INTO v_cat_lease    FROM "sys_dictionary_categories" WHERE "company_id" = p_company_id AND "category_code" = 'lease';
  SELECT "id" INTO v_cat_finance  FROM "sys_dictionary_categories" WHERE "company_id" = p_company_id AND "category_code" = 'finance';
  SELECT "id" INTO v_cat_repair   FROM "sys_dictionary_categories" WHERE "company_id" = p_company_id AND "category_code" = 'repair';
  SELECT "id" INTO v_cat_wechat   FROM "sys_dictionary_categories" WHERE "company_id" = p_company_id AND "category_code" = 'wechat';
  SELECT "id" INTO v_cat_other    FROM "sys_dictionary_categories" WHERE "company_id" = p_company_id AND "category_code" = 'other';

  -- 3.2 Baseline System Dictionary Items across the 29 Standard dict_codes
  INSERT INTO "sys_dictionary_items" ("company_id", "category_id", "dict_code", "item_key", "item_label", "sort_order", "is_system")
  VALUES
    -- Landlord domain (4 dict_codes: housing_other_withdraw, housing_cover_other_withdraw, housing_other_info, house_type)
    (p_company_id, v_cat_landlord, 'house_type', 'roughcast', '毛坯房', 1, true),
    (p_company_id, v_cat_landlord, 'house_type', 'simple',    '简装房', 2, true),
    (p_company_id, v_cat_landlord, 'house_type', 'remodeled', '改装房', 3, true),
    (p_company_id, v_cat_landlord, 'house_type', 'fine',      '精装房', 4, true),
    (p_company_id, v_cat_landlord, 'housing_other_withdraw', 'property_fee', '物业费扣款', 1, true),
    (p_company_id, v_cat_landlord, 'housing_cover_other_withdraw', 'utility_reimburse', '水电代付费用', 1, true),
    (p_company_id, v_cat_landlord, 'housing_other_info', 'ownership_cert', '产权证备案备注', 1, true),

    -- Tenant domain (5 dict_codes)
    (p_company_id, v_cat_tenant, 'tenants_other_cost', 'service_cost', '服务费', 1, true),
    (p_company_id, v_cat_tenant, 'tenants_other_cost', 'property_cost', '物管费', 2, true),
    (p_company_id, v_cat_tenant, 'tenants_other_deposit', 'key_cost', '钥匙押金', 1, true),
    (p_company_id, v_cat_tenant, 'tenants_other_deposit', 'card_cost', '水电气卡押金', 2, true),
    (p_company_id, v_cat_tenant, 'coupon_name', 'first_month_discount', '首月租金减免券', 1, true),
    (p_company_id, v_cat_tenant, 'tenant_checkout_type', 'normal_expire', '正常到期退房', 1, true),
    (p_company_id, v_cat_tenant, 'tenant_checkout_type', 'early_breach', '违约提前退房', 2, true),
    (p_company_id, v_cat_tenant, 'tenant_checkout_type', 'sublease_transfer', '转租换人退房', 3, true),
    (p_company_id, v_cat_tenant, 'tenants_other_info', 'emergency_contact', '紧急联系人备注', 1, true),

    -- Lease domain (7 dict_codes + reserve dictionaries)
    (p_company_id, v_cat_lease, 'source_of_channel', '58_city', '58同城', 1, true),
    (p_company_id, v_cat_lease, 'source_of_channel', 'xianyu', '闲鱼', 2, true),
    (p_company_id, v_cat_lease, 'source_of_channel', 'referral', '老租客转介绍', 3, true),
    (p_company_id, v_cat_lease, 'source_of_channel', 'miniapp', '小程序/公众号', 4, true),
    (p_company_id, v_cat_lease, 'renovation_progress', 'ready', '装修已完工', 1, true),
    (p_company_id, v_cat_lease, 'broadband_service_provider', 'telecom', '中国电信', 1, true),
    (p_company_id, v_cat_lease, 'follow_up_mode', 'wechat_call', '微信/电话回访', 1, true),
    (p_company_id, v_cat_lease, 'house_tag', 'near_subway', '近地铁', 1, true),
    (p_company_id, v_cat_lease, 'house_tag', 'private_bath', '独卫', 2, true),
    (p_company_id, v_cat_lease, 'demand_type', 'whole_demand', '整租、不限', 1, true),
    (p_company_id, v_cat_lease, 'demand_type', 'join_demand', '合租单间', 2, true),
    (p_company_id, v_cat_lease, 'joint_room_type', 'master_bedroom', '主卧带独卫', 1, true),
    (p_company_id, v_cat_lease, 'reserve_lease_purpose', 'lease_self_occupation', '自住', 1, true),
    (p_company_id, v_cat_lease, 'reserve_lease_purpose', 'lease_work', '办公', 2, true),
    (p_company_id, v_cat_lease, 'reserve_lease_purpose', 'lease_dormitory', '宿舍', 3, true),

    -- Finance domain (6 dict_codes)
    (p_company_id, v_cat_finance, 'income_expend_method', 'wechat_pay', '微信线上支付', 1, true),
    (p_company_id, v_cat_finance, 'income_expend_method', 'alipay', '支付宝', 2, true),
    (p_company_id, v_cat_finance, 'income_expend_method', 'bank_transfer', '银行转账', 3, true),
    (p_company_id, v_cat_finance, 'income_classify', 'operating_income', '主营租赁收入', 1, true),
    (p_company_id, v_cat_finance, 'expend_classify', 'rent_deposit_out', '房租或押金类支出', 1, true),
    (p_company_id, v_cat_finance, 'water_electric_gas', 'electricity_fee', '电费', 1, true),
    (p_company_id, v_cat_finance, 'water_electric_gas', 'water_fee', '冷水费', 2, true),
    (p_company_id, v_cat_finance, 'water_electric_gas', 'hot_water_fee', '热水费', 3, true),
    (p_company_id, v_cat_finance, 'water_electric_gas', 'gas_fee', '燃气费', 4, true),
    (p_company_id, v_cat_finance, 'company_other_income', 'company_misc', '公司其他收支', 1, true),
    (p_company_id, v_cat_finance, 'financial_institution', 'icbc', '中国工商银行', 1, true),

    -- Repair & Cleaning (2 dict_codes)
    (p_company_id, v_cat_repair, 'cleanup_type', 'routine_clean', '保洁退房打扫', 1, true),
    (p_company_id, v_cat_repair, 'repair_type', 'plumbing_elec', '水电维修', 1, true),

    -- WeChat (2 dict_codes)
    (p_company_id, v_cat_wechat, 'landlord_join_state', 'entrust_host', '全权委托托管', 1, true),
    (p_company_id, v_cat_wechat, 'landlord_join_progress_result', 'intent_confirmed', '已约上门勘房', 1, true),

    -- Other Admin (4 dict_codes)
    (p_company_id, v_cat_other, 'register_return', 'inspection_trip', '外勤看房/巡房', 1, true),
    (p_company_id, v_cat_other, 'storage_goods_type', 'appliance', '家用电器', 1, true),
    (p_company_id, v_cat_other, 'storage_goods_source', 'central_purchase', '集中采购', 1, true),
    (p_company_id, v_cat_other, 'storage_name', 'main_warehouse', '中心总库房', 1, true)
  ON CONFLICT ("company_id", "dict_code", "item_key") DO NOTHING;

  -- 3.3 Standard 7-Group Fee Subject Tree (121, 104, 57, 56, 122, 38, 102)
  INSERT INTO "fee_subjects" ("company_id", "level", "group_code", "subject_code", "subject_name", "trade_direction", "is_system_default", "sort_order")
  VALUES
    (p_company_id, 2, '121', 'rent',             '房租',               'RECEIVABLE', true, 10),
    (p_company_id, 2, '121', 'overdue_rent',     '超期房租',           'RECEIVABLE', true, 11),
    (p_company_id, 2, '121', 'deposit',          '押金',               NULL,         true, 12),
    (p_company_id, 2, '121', 'earnest',          '定金',               NULL,         true, 13),
    (p_company_id, 2, '121', 'coupon_deduct',    '抵扣代金券',         NULL,         true, 14),
    (p_company_id, 2, '121', 'late_fee',         '逾期违约金',         'RECEIVABLE', true, 15),
    (p_company_id, 2, '121', 'repair_charge',    '维修赔偿/收费',      NULL,         true, 16),
    (p_company_id, 2, '121', 'clean_charge',     '保洁费',             NULL,         true, 17),
    (p_company_id, 2, '121', 'platform_tech_fee','信息技术服务费',     'PAYABLE',    true, 18),
    (p_company_id, 2, '121', 'channel_fee',      '收款方/通道服务费',  'PAYABLE',    true, 19),
    (p_company_id, 2, '104', 'electricity_fee',  '电费',               NULL,         true, 20),
    (p_company_id, 2, '104', 'cold_water_fee',   '冷水费',             NULL,         true, 21),
    (p_company_id, 2, '104', 'hot_water_fee',    '热水费',             NULL,         true, 22),
    (p_company_id, 2, '104', 'gas_fee',          '燃气费',             NULL,         true, 23),
    (p_company_id, 2, '57',  'tenant_service',   '租客服务费',         'RECEIVABLE', true, 30),
    (p_company_id, 2, '57',  'tenant_mgmt',      '租客物管费',         'RECEIVABLE', true, 31),
    (p_company_id, 2, '56',  'owner_mgmt_deduct','房东物业费扣款',     'RECEIVABLE', true, 40),
    (p_company_id, 2, '56',  'owner_repair_deduct','房东维修费扣款',   'RECEIVABLE', true, 41),
    (p_company_id, 2, '122', 'other_misc',       '公司其他收支',       NULL,         true, 50),
    (p_company_id, 2, '38',  'salary_bonus',     '薪酬奖金类支出',     'PAYABLE',    true, 60),
    (p_company_id, 2, '102', 'landlord_rent',    '支付房东租金',       'PAYABLE',    true, 70),
    (p_company_id, 2, '102', 'landlord_utility', '支付房东水电物业费', 'PAYABLE',    true, 71)
  ON CONFLICT ("company_id", "group_code", "subject_code") DO NOTHING;

  -- 3.4 Default Company-Wide Business Rules (Inheritance Root Layer)
  INSERT INTO "business_rule_configs" ("company_id", "scope_type", "scope_id", "rule_domain", "business_type", "rule_key", "rule_payload")
  VALUES
    (p_company_id, 'COMPANY', p_company_id, 'RENTAL_DEFAULT', 'CENTRALIZED', 'rental_defaults:CENTRALIZED', '{"tenantsAdvanceDays": 15, "landlordAdvanceDays": 7, "defaultDepositMonths": 1, "alignLandlordExpireDate": false, "burnHouseWarnDays": 30}'::jsonb),
    (p_company_id, 'COMPANY', p_company_id, 'RENTAL_DEFAULT', 'WHOLE',       'rental_defaults:WHOLE',       '{"tenantsAdvanceDays": 15, "landlordAdvanceDays": 7, "defaultDepositMonths": 1, "alignLandlordExpireDate": false, "burnHouseWarnDays": 30}'::jsonb),
    (p_company_id, 'COMPANY', p_company_id, 'RENTAL_DEFAULT', 'JOINT',       'rental_defaults:JOINT',       '{"tenantsAdvanceDays": 15, "landlordAdvanceDays": 7, "defaultDepositMonths": 1, "alignLandlordExpireDate": true, "burnHouseWarnDays": 21}'::jsonb),
    (p_company_id, 'COMPANY', p_company_id, 'AUDIT_GATE',     NULL,          'contract_gates',  '{"tenantsBefore": false, "tenantsAfter": true, "housingBefore": false, "housingAfter": true, "reserveTakeRoomApprove": false}'::jsonb),
    (p_company_id, 'COMPANY', p_company_id, 'FINANCE_POLICY', NULL,          'finance_controls','{"reviewRequired": true, "auditRequired": true, "cashierRequired": true, "finalAuditRequired": true, "forbidModifyReceivable": true, "forbidDirectDeleteFlow": true, "requireReceiptImage": true}'::jsonb)
  ON CONFLICT ("company_id", "scope_type", "scope_id", "rule_domain", "rule_key") DO NOTHING;

  -- 3.5 Default SuperAdmin Position + Full 16-Flag Visibility Policy
  INSERT INTO "position_roles" ("company_id", "role_code", "role_name", "description", "is_super_manager", "data_range", "view_housing_data_mode", "updated_by_name")
  VALUES (p_company_id, 'SUPER_ADMIN', '管理员', '此职位由系统生成，拥有系统全部功能与数据权限', true, 'COMPANY', 1, '系统创建')
  ON CONFLICT ("company_id", "role_code") DO UPDATE SET
    "description" = EXCLUDED."description",
    "updated_by_name" = EXCLUDED."updated_by_name";

  SELECT "id" INTO v_admin_pos_id
  FROM "position_roles"
  WHERE "company_id" = p_company_id AND "role_code" = 'SUPER_ADMIN';

  INSERT INTO "visible_range_policies" (
    "company_id", "position_id", "view_refine_data_mode",
    "can_see_other_deposit_status", "can_see_other_treat_checkout",
    "can_see_other_treat_barter", "can_see_other_treat_sublease", "can_see_room_is_freeze",
    "other_store_not_rented", "other_store_oneself_deposit_status",
    "other_store_oneself_already_rented", "other_store_oneself_already_received",
    "other_store_other_treat_checkout", "other_store_other_treat_barter",
    "other_store_other_treat_sublease", "other_store_room_is_freeze"
  )
  VALUES (
    p_company_id, v_admin_pos_id, 3,
    true, true, true, true, true,
    true, true, true, true, true, true, true, true
  )
  ON CONFLICT ("position_id") DO NOTHING;
END;
$$;
