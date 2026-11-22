# 06 租后工单、微信服务与审批流域（Work Orders, WeChat & Approvals）Clean-Room 领域分析

## 1. 取证元数据与覆盖范围

- **取证 Evidence ID**：
  - **批次 06a（维修与微信服务）**：`ev_0e83a148b09bbf04660d855785356802a1751d24df6662a9bfd9157a30e9c7b2`（`evidence/06a-workorder-bundle.json`，`events.retained=265`, `dropped=0`）
  - **批次 06b（审批中心与我的待办）**：`ev_29eab41dd6b20f8b2253fd6a0bcc3c76dd26e049ca9706cf1a08e5b772946735`（`evidence/06b-approval-bundle.json`，`events.retained=566`, `dropped=5` 仅涉及静态 CSS `/static/css/models.css`）
  - **二期 10 大审批子页全量补采**：`ev_d9038ec3bfb04926b4f067a8023cff5332f86a30d7aacbe7e4b91881acbf2446`（`evidence/08c-approval-rbac-bundle.json`，提取剩余 9 个审批页签内嵌接口与 `authCode`）+ 静态分片 `5821.d15130f7.chunk.js`
- **采样方式**：基于已认证 Chrome 会话（`?_p=2`）只读访问以下 8 个路由，未执行派单、审批通过/驳回、删除、短信发送等写操作：
  1. `#/renting/maintenance`（内部登记与全渠道维修工单）
  2. `#/we-chat/repair`（微信公众号/小程序租客报修审核与派单）
  3. `#/we-chat/we-chat-feedback`（租客微信投诉与建议）
  4. `#/we-chat/house-checking-appointment`（微信预约看房线索）
  5. `#/we-chat/checking-out-sublease`（微信自助退房与转租申请）
  6. `#/approval/business`（业务审批中心，内嵌多页签 Thymeleaf 遗留页）
  7. `#/approval/reserved-house`（储备房源审批，内嵌 `/web/approval/center/reserve`）
  8. `#/process/my-todos`（流程待办与平台动态外链容器 `DirectVendorView` + 全局待办提醒窗）

---

## 2. 租后维修工单闭环与微信服务矩阵

### 2.1 全渠道维修工单 vs 微信自助报修

平台将报修拆为两条互补视图，共享基础房源/师傅/完工状态机，但围绕“前置审核、交差确认与客户点评”分治配置：

| 维度 | 全渠道维修管理（`#/renting/maintenance`） | 微信自助报修（`#/we-chat/repair`） |
| :--- | :--- | :--- |
| 视图/列配置 `listType` | `listType=53`（25 个可配列） | `listType=49`（23 个可配列） |
| 列表主接口 | `GET /web/api/v3/repairManage` | `GET /web/api/wechat/maintain/list` |
| 核心闭环字段差异 | 包含来源三端聚合 `source-count`（WeChat / PC / App）、费用汇总（`collectCost` 收租客费 / `partsCost` 配件花费）、`audit/settings`（自审开关）与 `showAiReturnVisitFlag`（AI 自动回访标识） | 强化租客自助交互属性：`wechat_item`（报修项目）、`wechat_status`（客服接单审核状态）、`wechat_comment` / `commentRequiredSetValue`（完工评价与点评强约束）、`videoUrl`/`img`、`lockType` |
| 派单/配置接口 | `GET /web/api/v3/repairCleanup/audit/settings`、`GET /web/api/v3/repairManage/preferences/home`（`confirmSet`, `repairType`, `isEnableUpdate`） | `GET /web/api/wechat/deal/get/2`（按门店绑定默认接收人 `salesmanPhone`/`repairName` 与催办提示语）、`GET /web/api/wechat/deal/get/carryout`（交差/修理类型/点评开关） |

- **工单完整生命周期字段（基于 46+77 字段并集）**：
  1. **登记/报修**：`companyRepairNO` / `companyRepairNum`（企业自编号）、`repairSource`（PC / APP / 微信）、`expectedTime`（期望上门时间）、`directEnterRepair`（**是否允许维修员直接进门**，关键租赁风控字段）、`goodsId`/`goodsName`（报修物品）。
  2. **审核与派单**：`preAuditStatus` / `wechat_status`（报修前置审核）、`dispatchUserId`/`Time`/`Name`（派单人时间）、`repairId`/`repairName`（维修师傅）、`receive`（**任务领取状态**）、`responsibility`（**责任归属**：租客/房东/公司，决定后续费用挂账对象）。
  3. **作业与完工交差**：`repairStatus`（施工进展）、`progress`/`progressList`（节点时间轴）、`intersection`（**是否交差**）、`confirmStatus` / `confirmPersonId` / `confirmTime`（完成确认人）。
  4. **费用核算与入账**：`collectCost`（向租客收取维修费）、`partsCost`（配件支出）、`creditStatus`（**审核入账状态**，关联财务应付/应收生成）。
  5. **回访与归档**：`returnStatus` / `returnVisitType` / `showAiReturnVisitFlag`（回访结果与 AI 语音回访标识）、`wechat_comment`（客户点评）。

### 2.2 微信租客触点三大辅助流

| 模块路由 | 核心接口与配置 | 关键业务建模要点 |
| :--- | :--- | :--- |
| `#/we-chat/we-chat-feedback` | `GET /web/api/wechat/complain/list`（`complainKind` 区分投诉/建议）、`customlist/loadCustomListByUser/50` | 追踪投诉工单的双闭环：**受理处理**（`is_handle`, `handle_id`/`time`）与 **反馈结果回访**（`is_done`, `is_result`, `result_man`/`time`, `housekeeper_id`），支持导出与删除 |
| `#/we-chat/house-checking-appointment` | `GET /web/api/wechat/bookroom/list`（33 字段） | 连接微官网/公众号推广 ID（`wechatHousingId`, `otherWechatExtensionIds`）到具体房源房间（`housingId`/`roomId`）、预约时段（`looking_time_slot`）、指派业务员 `agentId` 与看房结果 `result` 回填 |
| `#/we-chat/checking-out-sublease` | `GET /web/api/wechat/turn/checkout/list`（61 字段）、`loadCustomListByUser/51` | 同一单据表以 `type` / `check_type` 同时承载**退房申请**与**转租申请**（`showings_time` 转租看房时间）；**关键金融扩展**：直接收集租客退款银行信息（`accountName`, `accountNumber`, `bankName`, `branchName`），支持责任人交接（`isChange`, `changeId`, `butlerId`），且响应同合同表一样下发列级脱敏权限（`viewTenantsName`, `viewLeaseEndtime`, `viewTenantsPhone`） |

---

## 3. 业务审批中心与 BPM 工作流集成

### 3.1 业务审批中心 10 大页签全量契约（`#/approval/business` & `08c` 补采）

`#/approval/business` 与 `#/approval/reserved-house` 现网以 **SPA 外壳嵌套 Thymeleaf Iframe** 方式运行，核心由 `/web/approval/business/toBusinessApprovalInnerPage` 托管 **10 大业务审批子页签**（已通过 `06b` + `08c` 完整抓包提取）：

| 审批场景页签 | 菜单可见 `authCode` | 节点配置 (`point`) | 审批开关配置接口 (`GET`) | 列表查询接口 (`GET`) | 核心审批写入 / 导出接口（提取自子页源码） |
| :--- | :--- | :---: | :--- | :--- | :--- |
| 租客租前审核 | `focus_lease_before_see` | `1` | `/web/config/approval/set/state/32/before_renting_tenant_check` | `/web/approval/center/getTenantsAudit` | 同租客租后审核（`beforeAfter/add`, `focus/audit/*`） |
| 租客租后审核 | `focus_lease_after_see` | `2` | `/web/config/approval/set/state/32/after_renting_tenant_check` | `/web/approval/center/getTenantsAudit` | `focus_lease_after`：`/web/check/beforeAfter/add`, `batchAddNew`, `/web/focus/audit/judge`, `setAllPassedNew` |
| 房东租前审核 | `focus_lanlord_before_see` | `4` | `/web/config/approval/set/state/32/before_renting_landlord_check` | `/web/approval/center/getHousingAudit` | `focus_lanlord_before`：`/web/check/beforeAfter/add`, `/web/focus/audit/judge`, `setAllPassed` |
| 房东租后审核 | `focus_lanlord_after_see` | `5` | `/web/config/approval/set/state/32/after_renting_landlord_check` | `/web/approval/center/getHousingAudit` | `focus_lanlord_after`：`/web/check/beforeAfter/*`, `/web/focus/audit/*` |
| 租客退房审批 | `focus_room_tenant_check_out_record_see` | `3` | `/web/config/approval/set/state/33/is_checkout` | `/web/approval/center/getCheckoutList` | `focus_room_tenant_check_out_record_audit`：`/web/checkout/tenants/updateApproval`, `/web/approval/center/click/addSign` |
| 房东退房审批 | `landlord_check_out_record_see` | `6` / `8` | `/web/config/approval/set/state/33/is_housing_checkout` | `/web/approval/center/getLandLordCheckoutList` | `landlord_check_out_record_audit`：`/web/approval/center/approveHousingCheckOutList/exportExcel` |
| 交割单审批 | `focus_room_delivery_order_see` | — | — | `/web/approval/center/getDeliveryOrderPageInfo` | `focus_room_delivery_order_check`：`/web/approval/center/updateStateByIdAndUser/` |
| 代金券审批 | `focus_room_coupon_check_see` | — | — | `/web/approval/center/getCouponList` | `focus_room_coupon_check`：`/web/focus/coupon/checkCoupon`, `/saveBatchAudit` |
| 定金退款审批 | `earnest_refund_see` | `7` | — | `/web/approval/center/earnestRefund/list` | `earnest_refund_approve`：`/web/approval/center/earnestRefund[/refusePage/]`, `/info/` |
| 定金登记审批 | `query_earnest_approve` | `10` | — | `/web/approval/center/earnest/apporve/list` | `add_earnest_approve`：`/web/approval/center/earnest/apporve/exportExcel` |

- **储备房源审批**（`#/approval/reserved-house`）：加载 `/web/approval/center/reserve` -> `GET /web/approval/center/getReserveApproveList`（入参 `approveType`, `houseNum`, `salesmanId`, `storeId`）。
- **静态分片 `5821.d15130f7.chunk.js` 补充（微信服务写操作）**：预约看房结果回填 `POST /web/api/wechat/bookroom/add/result`、微信收款账目对照 `GET /web/api/wechat/paylog/list/finance`、退房/转租代办与进展流转 `POST /web/api/wechat/turn/checkout/{addProgress|add/result|agent/checkout|agent/sublease}`、房东反馈处理 `/web/api/wechat/landlord/feedback/{remind|renew|rescission}/{list|detail|add/result}`。

### 3.2 我的待办与工作流混合模式（`#/process/my-todos`）

- 结合路由分片 `73517.*.chunk.js`（组件 `ProcessMyTodos` -> `WorkProcess` -> `DirectVendorView`）实测：
  - 页面首先请求 `GET /web/api/token/getLoginToken` 获取临时跨系统令牌 `bpmToken`；随后 `DirectVendorView` 动态构造 `<iframe class="vendor-view__iframe">` 指向菜单元数据 `submenusById[route.meta.id].menuUrl + "&token=" + bpmToken`（支持 `?routeFlag=...` 走 `LEGACY_ROUTE_MAP`）。
  - 同时，系统全局挂载了一套强交互的**“我的待办”消息提醒列表框**（可从右上角“首页设置”开关控制弹出），对高敏财务操作（如“修改财务账单提醒”、“删除财务账单提醒”并精确记录操作时间、操作人与涉及金额/房源）强制逐条确认已读后才允许关闭。

---

## 4. Clean-Room 领域建模建议与已知缺口（Unknowns）

### 4.1 架构启发（面向 `mengine-rental`）

1. **维修“入账状态（`creditStatus`）”与责任划分前置**：工单完成后先确定责任方（公司/房东/租客），再流转财务入账审核，杜绝口头维修账目黑洞。
2. **“允许直接进门”与看房/维修授权联动**：工单与预约看房均应记录租客是否允许未在场直接进门，作为下发一次性电子门锁临时密码的风控前提。
3. **统一工单与审批事件总线**：将“租前/租后/退房/定金退款/代金券/交割单”统一抽象为状态机可插拔的审批单（`ApprovalInstance`），不再拆成 10 套隔离的 iframe 表。

### 4.2 当前未观测项（Unknowns）

- **已解决项**：业务审批中心其余 9 个历史页签的 URL、`authCode`、列表查审接口与审批节点配置端口已于 `08c` 全量提取补齐。
- **剩余未观测项**：当前账号下 `getTenantsAudit` 与 `getReserveApproveList` 返回为空数组 `[]`；第三方 BPM 独立子域名（`DirectVendorView` 目标页）内部请求与线上实际“通过/驳回” POST 请求体未执行写操作捕获。
