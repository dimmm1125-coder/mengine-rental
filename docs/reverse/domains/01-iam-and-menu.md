# 01 - 全房通认证体系、RBAC 权限、菜单导航与工作台模型

> **脱敏与洁净说明**：本文档仅沉淀字段名、数据类型、枚举定义、菜单导航结构、权限码命名规则与静态路由架构，已彻底剔除真实企业名称、员工姓名、手机号、商户号与会话凭证。

---

## 一、证据来源与覆盖说明

| 采集项 | REA Evidence ID | 本地证据文件 | 覆盖与局限性 |
| :--- | :--- | :--- | :--- |
| 登录态 `#/home` 初始化抓包 | `ev_c887130b1b790177f3f3138f0a7b3c50abd7c9dac2821ad1a869611dd01ef7e6` | `evidence/01-home-bundle.json` | 完整捕获 25 个引导与仪表盘 XHR 接口（`menu/tree`、`getLoginUser`、`version/configs`、`dashboard/template/initial` 等） |
| 扩展仪表盘卡片抓包（`02` 启动段） | `ev_482d77a3d4effe3074a5e61ef95a936ef1a2981b6953d412eb76f235604e572d` | `evidence/02-property-bundle.json` | 补全工作台下半区统计卡片接口（出房/收房业绩、空置预警、合同概况、智能设备概况、房源总览等） |
| SPA 运行时前端包静态路由提取 | `ev_659ea1841c0e1ab9bc0e05815b90747a11ebf7e51d68133e73a87bfac52ffea0` | `evidence/01-web-bundle.json` | 共枚举出 183 条前端路由；`endpoints` 视图在该静态特征下为空（具体 API 主要在业务分片与动态 XHR 中） |

---

## 二、登录用户、企业主体与组织架构模型

### 1. 当前登录用户与权限载荷（`GET /web/api/common/getLoginUser`）
响应主体 `data` 包含两大部分：
- **`userInfoVO`（用户与企业上下文）**：
  - 身份与凭证：`id` (int)、`account` (str)、`userName` (str)、`phone` (str)、`idcard` (str|null)、`userHead` (str|null)、`userType` (int)、`admin` (bool)、`accessToken` (str)、`refreshAccessToken` (str)、`loginIp` (str)
  - 所属企业与城市：`companyId` (int)、`companyName` (str)、`companyAbbreviation` (str)、`corUrl` (str)、`city` (str)、`workStoreId` (int|null)、`workGroupId` (int|null)
  - 岗位与角色数组 `roles[]`：`{ id: int, roleName: str, roleCode: str, isSuperManager: int }`、`positionName` (str)
  - 账号状态与引导标志：`status`、`loginMode`、`updatePwdSum` (int)、`isFinishGuide`、`isFirstGrant` (int)、`isFirstFinance` (int)
  - 业务能力开关：`viewHousingDataMode` (int)、`achievementStatisticsOpenState` (int)、`achievementReviewOpenState` (int)、`achievementPreferencePreBill` (int)、`isBill3` (bool)、`isRelaxed` (bool)、`isWechatHousing` (bool)、`isTenantCheckOutSign` (bool)、`tianKongLock` (bool)
- **`userAuthorityVoList[]`（扁平化细粒度功能权限码列表）**：
  - 结构：`{ userId, authorityId, authCode: str, authorityUrl, authorityName }`
  - 本次观测共返回 **1,160 个权限码（`authCode`）**，按业务域前缀清晰划分（`focus_*` 集中式、`whole_*` 整租、`joint_*` 合租、`finance_*`/`new_finance_*` 财务、`wechat_*` 微信、`lock_*`/`water_*`/`smart_*` 智能硬件、`reserve_*` 储备、`approval_*` 审批、`salary_*`/`oa_attendance_*` 人事考勤等）。

### 2. 城市 → 门店 → 部门/小组层级与员工字典
- **城市筛选树**（`GET /web/api/v3/staff/index/city/selected`）：`selectAll` + `cityList[]`（`cityId`, `cityName`, `selected`, `storeList[] { storeId, storeName, selected }`）。
- **门店与分组树**（`GET /web/api/v3/company/store/group?isFilterView=1&isContainDelete=2&fillingOtherStoreFlag=1`）：`[{ cityId, cityName, storeList: [{ storeId, storeName, isDelete, groupList }] }]`。
- **员工下拉/足迹字典**（`GET /web/api/common/footprint/getUserInfo[?queryQuit=1]`）：`[{ userId, userName, userPhone, idCard, positionId, positionName, storeId, storeName }]`（支持通过 `queryQuit=1` 区分在职与含离职员工）。

---

## 三、完整系统菜单树（`GET /web/api/v3/home/menu/tree?treeType=1`）

系统一级菜单分为 **10 大主模块**；二级页面存在**新版 Vue SPA（`/spa/#/...` 或 `/contract-management/...`）与老版服务端页面（`/web/...`）并存**的演进特征：

| 一级模块（`menuCode`） | 二级子菜单（`menuName`） | `menuCode` | 路由 / URL 形态 | 技术栈归属 |
| :--- | :--- | :--- | :--- | :--- |
| **租赁管理** (`lease`) | 合租管理 | `joint_lease` | `/spa/compat/shared.html`（对应 SPA `/renting/shared-house`） | SPA 兼容壳 |
| | 整租管理 | `whole_lease` | `/spa/compat/exclusive.html`（对应 SPA `/renting/exclusive-house`） | SPA 兼容壳 |
| | 储备房源 | `reserve_housing` | `/web/reserve/housing/toList` | 老版服务端页 |
| | 储备客源 | `reserve_client_source` | `/web/reserve/client/toList` | 老版服务端页 |
| | 维修保洁 | `repair_cleanup_new` | `/spa/#/renting/maintenance` | Vue SPA |
| | 智能硬件 | `smart_hardware` | `/spa/#/smart-hardware/hardware-management` | Vue SPA |
| **财务管理** (`2`) | 流水账 | `finance_flow` | `/spa/#/finance/daily-account` | Vue SPA |
| | 欠款统计 | `flowing_arrearage` | `/web/finance/getArrearagePage` | 老版服务端页 |
| | 收支计划 | `income_expend_plan` | `/web/income/expend/plan/toPlanListPage` | 老版服务端页 |
| | 代付管理 | `finance_entrust` | `/web/entrust/toEntrustList` | 老版服务端页 |
| **审批中心** (`approval_center`) | 业务审批 | `approval_center_business` | `/web/approval/business/view` | 老版服务端页 |
| | 储备审批 | `approval_center_reserve` | `/web/approval/center/reserve` | 老版服务端页 |
| | 申请管理 | `approve_manage` | `/web/approve/attendance/listPage` | 老版服务端页 |
| **合同管理** (`treaty_contract`) | 租客合同 | `tenant_contract` | `/contract-management/tenant-contract-managemen` | SPA |
| | 房东合同 | `housing_contract` | `/contract-management/housing-contract-management` | SPA |
| **人事行政** (`attendance`) | 人事管理 | `personnel_management` | `/spa/#/human-resource/personnel` | Vue SPA |
| | 薪资管理 | `salary_management` | `/spa/#/human-resource/wage` | Vue SPA |
| | 考勤管理 | `attendance_mgr` | `/spa/#/human-resource/work-attendance` | Vue SPA |
| | 工作职责 | `work-responsibility` | `/spa/#/human-resource/job-duty` | Vue SPA |
| | 出门管理 | `egress_management` | `/spa/#/human-resource/business-trip` | Vue SPA |
| | 库房管理 | `storage_room` | `/spa/#/human-resource/storage-room` | Vue SPA |
| **微信管理** (`weixin_manage`) | 微信报修 | `wechat_maintain` | `/spa/#/we-chat/repair` | Vue SPA |
| | 微信投诉 | `wechat_complain` | `/spa/#/we-chat/we-chat-feedback` | Vue SPA |
| | 预约看房 | `order_see_house` | `/spa/#/we-chat/house-checking-appointment` | Vue SPA |
| | 退房转租 | `wechat_message` | `/spa/#/we-chat/checking-out-sublease` | Vue SPA |
| | 微信公告 | `wechat_notice` | `/spa/#/we-chat/announcement` | Vue SPA |
| | 微信收款 | `wechat_paylog` | `/spa/#/we-chat/payment-record` | Vue SPA |
| | 房东反馈 | `wechat_landlord` | `/spa/#/we-chat/landlord-feedback` | Vue SPA |
| | 房东加盟 | `landlord_join` | `/spa/#/we-chat/landlord-join` | Vue SPA |
| | 评价管理 | `wechat_satisfaction` | `/spa/#/we-chat/tenant-satisfaction` | Vue SPA |
| **营销推广** (`other_service`) | 代金券 | `cash_coupon` | `/spa/#/marketing/cash-coupon?...` | Vue SPA |
| | 房源推广 | `will_published` | `/web/htg/toBasePage?...` | 老版服务端页 |
| | 出房通 | `out_house_tong` | `/qd/disabled?source=1` | 外部/受控页 |
| | 58 租客 | `five_eight_tenant` | `/web/extention/fiveeight/toFiveSignListPage?...` | 老版服务端页 |
| | 微信发房 | `menu_housing_promotion` | `/web/extention/wechat/toBaseListPage?...` | 老版服务端页 |
| | 资金监管 | `shenzhen_jianguan` | `/spa/#/marketing/capital-supervise?...` | Vue SPA |
| **商务中心** (`business`) | 在线商城 | `business_online_store` | `/spa/#/business/online-store` | Vue SPA |
| **统计报表** (`statistics`) | 业绩报表 | `menu_performance_statistics` | `/spa/#/statistical-statements/performance-statements` | Vue SPA |
| | 财务报表 | `menu_fiance_statistics` | `/web/finance/reportform/getIncomeReportPageV3` | 老版服务端页 |
| | 退房报表 | `menu_checkout_statistics` | `/web/statistics/comprehensive/toStatisticsCheckOutList` | 老版服务端页 |
| | 其他报表 | `menu_comprehensive_report` | `/spa/#/statistical-statements/other-statements` | Vue SPA |
| | 运营统计 | `operate_statistics` | `/spa/#/statistical-statements/operation-statistics` | Vue SPA |
| **系统设置** (`system_code`) | 店面设置 | `store_set` | `/web/store/storeList`（`type: 4`） | 老版服务端页 |
| | 员工授权 | `user_config_code` | `/spa/#/system-settings/permission` | Vue SPA |
| | 字典设置 | `dic_set` | `/web/dic/list` | 老版服务端页 |
| | 合同设置 | `sys_contract_model` | `/spa/#/system-settings/contract` | Vue SPA |
| | 短信设置 | `sms_model` | `/spa/#/system-settings/short-message` | Vue SPA |
| | 微信设置 | `weixin_set` | `/spa/#/system-settings/we-chat` | Vue SPA |
| | 支付设置 | `wechat_middleShot` | `/spa/#/system-settings/Payment` | Vue SPA |
| | 回收站 | `system_recycle` | `/spa/#/system-settings/recycle-bin` | Vue SPA |
| | 黑名单 | `system_blacklist` | `/spa/#/system-settings/tenant-blacklist` | Vue SPA |

> **补充发现**：结合 `analyze_web_bundle` 提取的 **183 条全量 SPA 路由**（`ev_659ea184...`），SPA 侧还包含大量按模块权限/灰度开关挂载的路由（部分当前账号菜单未展示），包括：`/renting/centralized-house`（集中式公寓）、`/renting/reserved-house`、`/renting/reserved-customer`、`/renting/hotel-order`（日租酒店）、`/renting/decorate_report`、`/renting/patrol-house`、`/finance/account-bill`、`/finance/billing-management`、`/finance/partner`、`/finance/rights-and-responsibilities`、`/process/*`（新版工作流审批引擎）、`/housing-verify/*`（房源核验）、`/statistical-statements/bi-dashboard`、`/wallet/*` 等。

---

## 四、全局 Feature Flags 与工作台（Dashboard）架构

### 1. 企业级特性开关体系（`GET /web/api/v3/version/configs`）
系统通过键值对数组 `[ { configKey, configValue, appVersion, appUpdateTips } ]` 下发租户级灰度/定制能力，主要分为几类：
- **基础地图与币种**：`SET_MAP = BAIDU`、`SET_CURRENCY = CNY`
- **认证与安全**：`LOGIN_IP_LIMIT`、`LOGIN_LOG`、`LOGIN_UNIQUE_CODE`、`TURN_OFF_LOCATION_NOT_LOG_OUT`、`USER_AUTH = ON`
- **房源与租赁模式**：`FOCUS_JOINT_MODEL`、`JXJC_ROOM_BED_MANAGE`（床位管理）、`ROOM_BUTLER`（管家）、`ROOM_SHARE`、`PATROL_HOUSE`（巡房）、`ENTERPRISE_TENANT`（企业租客）、`TRUST_LEASE`、`NORMAL_RENTAL`
- **合同与签约**：`CONTRACT_V3 = ON`、`TENANT_CHECK_OUT_ONLINE_SIGN = ON`（退房线上签字）、`RICH_TEXT_CONTRACT`、`MULTIPLE_CONTRACT_SUBJECT`、`TRIPARTITE_CONTRACT_NEW`、`CONTRACT_COMPLIANCE`
- **财务与账单**：`PERFECT_BILL = ON`、`PERFECT_FINANCE = ON`、`EXCLUDE_FINANCE = ON`、`ADD_BILLING_PERIOD = ON`、`SUB_LEDGER_MERCHANT`（分账商户）、`APARTMENT_PROFIT`、`APPLY_INVOICING`、`ELECTRONIC_INVOICING_VERSION`
- **智能硬件适配器**：`SMART_DEVICE_ADAPTER = ON`、`GATEWAY = ON`、`TIANKONG_LOCK`、`ZHIFANG_LIANWANG_LOCK`、`HANYU_SMART = ON`、`YUNDING_ERGO`、`GUOJIA_NEW`、`DANBEI_ELECTRICITY_NEW`、`GUOMIN_NEW`、`RUANKU_NEW`、`SMART_ELECTRICITY_LOCAL_PUBLIC_SHARE = ON`（本地电表公摊）、`JOINT_WATER_PREPAY = ON`（合租水费预付费）

### 2. 可配置工作台网格（`GET /web/api/v3/dashboard/template/initial`）
工作台支持按角色视图（`homepageType: "boss"` / `personViews` / `commonViews`）与坐标网格（`cardX`, `cardY`, `cardSort`, `classification`）动态编排卡片：

| `classification` | `cardCode` | 对应业务数据接口 |
| :--- | :--- | :--- |
| `finance` | `dueReceivable` / `duePayable` / `futureRecv` / `futurePay` | `GET /api/v4/lease/home/income/expend/time?incomeExpendType={1\|2}[&timeType=34]`（注意此处升级到了 `/api/v4/`） |
| `finance` | `overdueTenant` | `GET /web/api/v3/home/boss/tenant/overdue/count` + `GET /web/api/v3/home/common/arrears/amount?arrearsIdentity=1&arrearType=1`（按逾期天数分桶：今日、1-3天、4-7天、8-10天、11-15天、15天以上） |
| `contract` | `tenantExpired` / `contractManage` | `GET /web/api/lease/v1/contract/count?userType=1`（`toBeSignCount`, `signedCount`, `willExpireCount`, `expiredCount`） |
| `house` | `houseOverview` / `occupancyRate` / `vacancyRateMonth` | `GET /web/api/v3/home/common/housing/statistics`、`GET /web/api/v3/home/boss/rent/rate?businessType=4`（按 `focus` 集中 / `whole` 整租 / `joint` 合租三维统计出租/空置/冻结/配置中） |
| `house` | `rentGapAvg` / `renewalRate` | `GET /web/api/v3/home/boss/average/rent/difference?businessType=4` |
| `house` | `remainingValue` / `liabilities` | `GET /web/api/v3/home/boss/surplus/value?queryType=1` |
| `house` | `vacancyAlert` / `halfYearVacancy` | `GET /web/api/v3/home/boss/vacant-warning`（空置天数分段预警 + 房源占用构成） |
| `operation` | `bossHalfYearOut` / `bossHalfYearIn` / `companyPerformance` | `GET /web/api/v3/home/boss/half-year/achievement?month=6&queryMode=1&queryType=2` |
| `workbench` | `smartDeviceAll` | `GET /web/api/v3/smart/devices/title/count?deviceType=1`（`total`, `onLineTotal`, `offLineTotal`, `onTotal`, `offTotal`, `lowTotal`） |
| `workbench` | `myReminder` / `latestNotice` | `GET /web/api/v3/home/common/agent/list?pageNum=1&pageSize=10&isFinish=1`、`GET /web/api/v3/home/common/notice/info/1` |
| 顶栏状态 | 全局状态栏 / 钱包状态 / 签章提醒 | `GET /web/api/v3/home/common/header-toolbar/status`、`GET /web/api/v3/home/common/prompt/status`、`POST /web/api/contract/v1/base/contract-account-status` |

---

## 五、待确认项（Unknowns）

- 当前登录账号未在菜单中直接开启「集中式公寓」菜单项（但可通过路由 `/spa/#/renting/centralized-house` 访问且有 0 套集中房源）；未开启的隐藏子模块菜单结构及按钮级控制细节需结合对应模块的页面抓取进一步确认。
- `/web/api/v3/tab-config` 当前返回空 `tabs`；多页签持久化保存接口尚未观测到写入动作。
