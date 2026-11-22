# 04 财务账单与代付域（Finance, Billing & Payout）Clean-Room 领域分析

## 1. 取证元数据与覆盖范围

- **取证 Evidence ID**：
  - 一期财务抓包：`ev_d3de691dfa2b6fd74a440598a1412e6ba9bae6f088582036966438b24f68a3a8`（`evidence/04-finance-bundle.json`，`events.retained=706`, `dropped=4` 仅涉及静态样式 `/static/css/models.css`）
  - 二期详情与加密包还原：`ev_2ff7a77f3eba351a127e69b5e9df0a4e775bffe3b4370960dc40e66d0f10b5f6`（`evidence/08a-details-bundle.json`）及 `ev_d9038ec3bfb04926b4f067a8023cff5332f86a30d7aacbe7e4b91881acbf2446`（`evidence/08c-approval-rbac-bundle.json`，含 `bill/item/type?scene=1`）+ `08-static/app.77ecc720.js`
- **采样方式**：基于已认证 Chrome 会话（`?_p=2`）只读访问以下 6 个财务 SPA 路由（含 3 个内嵌 Thymeleaf 遗留页），未执行记账、平账、删除、催收或代付出款写操作：
  1. `#/finance/daily-account`（日常账目）
  2. `#/finance/account-bill`（账单汇总 / 账目明细）
  3. `#/finance/arrears-statistics`（欠费统计 -> iframe `/web/finance/getArrearagePage`）
  4. `#/finance/income-expenditure-plan`（收支计划 -> iframe `/web/income/expend/plan/toPlanListPage` 与无房源计划 `/web/irrelevant/housing/plan/toIrrHsgPlanListPage`）
  5. `#/finance/paying-for-another`（代付/批量出款 -> iframe `/web/entrust/toEntrustList`）
  6. `#/finance/billing-management`（开票管理）

---

## 2. 账单引擎架构：ES 双视图检索与加密分页

### 2.1 日常账目与账单列表（`daily-account` / `account-bill`）

- 两个路由共用 **v4 账单搜索引擎**（`GET /web/api/v4/finance/bill`）与 **ES 索引同步状态探针**：
  - `GET /web/api/v4/finance/es/refresh/config/status` -> `{billRefreshCompleted: bool, flowRefreshCompleted: bool}`（账单与流水均异步同步至 Elasticsearch 提供检索）。
  - `GET /web/api/v4/finance/bill/search` -> 返回按 `sourceType`、`propertyAddr`、`keyword` 聚合的命中文档统计（`docCount`），用于顶部万能检索框自动提示与快速定位。
- **汇总 vs 明细双列模式（`listType=97` vs `listType=98`）**：
  - 界面右上提供 `汇总` / `明细` 切换；`list-view` 固定以 `listType=97` 控制筛选器，而 `list-config` 分别拉取 `listType=97`（列 `source_type_name` 显示为“账单来源”）与 `listType=98`（列 `source_type_name` 显示为“明细”）。
  - 列表核心 16 列：`house_code`(房源编号，固定左冻结)、`store_name`(店面)、`area_name`(区域)、`sale_type`(业务类型)、`location`(物业地址)、`source_type_name`(账单来源/明细)、`trade_name`(收付款人)、`trade_date`(应收付日)、`bill_term`(缴费次数)、`bill_period`(账单周期)、`late_money`(逾期费用)、`all_trade_money`(应收付金额)、`all_real_money`(实收付金额)、`bill_status`(收付状态)、`salesman_name`(业务员)、`butler_name`(管家)。
- **9 态账单状态单选组（Radio Group）**：
  - `全部`、`应收`、`应付`、`待收`、`待付`、`逾期`、`已收`、`已付`、`待平账`（页面默认高亮 `待平账`）。
- **高频批量作业与消息提醒**：
  - 顶部按钮：`记账`（`daily-account` 独有）、`导出汇总`、`批量催收`、`批量生成流水`。
  - 扫码待处理角标：`POST /api/finance/qrcode/tips` -> `{total: int, status0: int}`，监控线上扫码收款未核销/待入账流水。
  - **加密传输**：主列表接口 `GET /web/api/v4/finance/bill?encryptedData=...` 请求参数与响应 `data.encryptedData` 均走前端/后端对称加解密。

---

## 3. 费用科目体系与财务风控参数

### 3.1 多级费用科目树（`bill-item-sun-type`）

通过 `GET /web/api/v4/finance/flow/item/bill-item-sun-type` 与 `GET /web/api/v3/dic/find/finance_common_dic/2` 获取了完整的 7 大费用一级类目及核心二级科目：

| 一级 `billItemType` | 类目名称 | 典型二级科目（实测） |
| :---: | :--- | :--- |
| `121` | **财务基础类目**（共 48 项） | 房租、超期房租、押金、定金/补交定金/定金退款/抵扣定金、抵扣代金券、预存费/预存水费/预存电费/预存其他费、水电欠费、逾期费、违约金（租客违约/赔房东违约金/房东赔违约金/退定违约盈利）、转租结算/转租服务费、换房服务费、租客退房/房东退房、他人欠公司/公司欠他人、收款方服务费、信息技术服务费（租客/商户）、免租期、保洁费、装修费、物品增配、赔偿费、垃圾费、收视费、卖东西给房东、其他应退/其他费 |
| `104` | **水电缴费项目** | 电费、水费、气费 |
| `57` | **租客其他付费** | 服务费、物管费、中介费、预存费、预存电费、钥匙押金、水电气卡押金、手续费、税费、其它收费 |
| `56` | **房东其他扣款** | 物业费、水费、电费、宽带费、维修费、维修方案、清洁费、密码锁、抵扣装修款、配置款抵扣、手续费、其它扣费 |
| `122` | **其他收支项目** | 公司其他收支、预支工资 |
| `38` | **支出种类**（带三级 `sunList`） | 薪酬奖金类支出、房租或押金类支出、其他类支出 |
| `102` | **支付房东其他费** | 租金、水费、电费、燃气费、物业费、维修费、其他 |

> 模型启发：系统将“信息技术服务费（租客/商户）”与“收款方服务费”显式建模为一级财务基础科目，直接支撑线上支付通道手续费承担方拆分与平台抽佣分账。

### 3.2 财务规则开关（`GET /web/api/finance/set/sortSetPage`）

接口返回 46 个开关 ID 与值键（覆盖 23 组核心风控规则）：
- **审复与锁账控制**：`reviewSet`（财务复核）、`auditSet`（财务审核）、`auditInfluence`（审核状态对账务操作约束）、`beforeNow`（历史账期保护）、`noUpdateMoney`（禁止修改应收金额）、`directDeleteFinance`（允许直接删除账单）。
- **生成与合并策略**：`branchBillSet`（分店独立出账）、`financeMergeSet`（同周期/同收付人账单合并）、`registerSet` / `noRegisterRent`（未签约前租金生成限制）、`noDeposit` / `noTenantDeposit`（无押金限制）、`noGoodsAdd`（物品增配关联出账）、`noPlan`（无收支计划管控）。
- **出款与凭证**：`earnestCashier`（定金出纳流）、`finalSet`（尾款/平账阈值设置）、`entrustInfluence`（代付风控联动）、`pictureSet`（记账必填凭证图片）。
- **费用预警**：`prptyFeesWarng`（物业费到期预警）、`energyFeesWarng`（水电能源欠费预警）、`noStaffSalary` / `sortSet`。

---

## 4. 欠费统计、收支计划、代付分账与开票

### 4.1 欠费统计（`/finance/arrears-statistics`）

- 统计卡片 `POST /web/finance/getArrearageTotalMoney`：`totalCount`、`arrearageMoney`（欠费总额）、`realPayMoney`（已补缴）、`restTotalMoney`（剩余未结）。
- 明细列表 `GET /web/finance/getArrearageList`：按 `arrearageType`、`arrearsIdentity`（欠费人身份：租客/房东等）、`arrearageStatus`、`roomType`、`repayTime`（承诺还款日）与时间范围过滤。

### 4.2 收支计划（`/finance/income-expenditure-plan`）

- 路由同时加载**房源关联收支计划**（`/web/income/expend/plan/toPlanListPage` -> `POST /web/income/expend/plan/getPlanList`，入参 `businessType`, `statisticsMonth`, `planType`, `auditStatus`, `storeIdsStr`）与**无房源独立计划**（`/web/irrelevant/housing/plan/toIrrHsgPlanListPage`）。

### 4.3 代付/委托出款（`/finance/paying-for-another`）

这是平台面向“包租/托管房东打款”或“批量代付出款”的资金清算子域：
- **汇总接口**：`GET /web/entrust/getEntrustTotal`
  - 返回：`totalCount`、`totalShouldAmount`（应代付总额）、`totalQftService`（平台服务费）、`totalAcutalAmount`（实际出款总额）、`totalService`（通道手续费）、`totalAmount`。
- **出款单列表**：`GET /web/entrust/getEntrustList`（41 个实体字段）：
  - **批次与支付单**：`id`, `companyId`, `orderNo`, `batchNo`, `merchantNo`（商户号）, `publicTag`（对公/对私标志）, `orderStatus`, `retMsg`（通道回执消息）, `actualPayTime`, `reason`。
  - **金额拆分链**：`amount`（申报金额）、`qftMoney` / `qftServiceMoney`（平台划拨金额与平台服务费）、`entrustSetType` / `entrustSetRate`（手续费配置模式与费率）、`serviceCharge` / `serviceMoney`（银行/第三方通道费）、`finalMoney`（最终到账净额）。
  - **收款人银行信息与关联**：`realName`, `bankCardNo`, `bankcardInfo`（开户行名称）, `financeId`（反查关联的 `daily-account` 账单流水）, `housingName`, `address`, `storeId`, `contractSubjectId`（签约主体）。

### 4.4 开票管理（`/finance/billing-management`）

- 接口：`GET /web/api/v3/ticket-record/getTicketRecordList?pageNum=1&pageSize=18`。
- 实体视图列（10 列）：`开票类型`、`发票抬头`、`发票税号`、`发票金额(元)`、`业务类型`、`申请人`、`申请时间`、`开票状态`、`开票时间`、`其他操作`。

---

## 5. 二期解密还原：v4 账单、明细与资金流水全量 Schema（08a + 08c 补采）

通过还原 `app.77ecc720.js` 的 AES-128-CBC 传输层拦截器并只读请求详查接口，完全补齐了账单主表、单笔明细与实际资金流水的核心建模字段：

### 5.1 账单分页、明细列表与单笔详情（`v4/finance/bill` & `bill/item`）

- **`GET /web/api/v4/finance/bill?encryptedData=...`**（汇总模式 **50 字段**；查询入参样本：`{pageNum: 1, pageSize: 20, mode: "1", startTime, endTime, quickType: "8", sort: "", isAccurate: false}`，其中 `quickType="8"` 对应“待平账”）：
  - 核心金额拆解：`totalTradeMoney`, `totalItemtradeMoney`, `totalRealMoney`, `totalRealCompleteMoney`, `totalDebtMoney`, `totalLateMoney`, `totalServiceMoney`；
  - 状态标志：`billStatus`, `flowAuditStatus`, `isOverdue`/`overdueDays`, `isBadDebt`, `isDelay`, `isRenew`/`renewTimes`, `isRecreate`, `isFrozen`, `isInvalid`, `originalId`（关联来源合同或工单 ID）, `billCode`。
- **`GET /web/api/v4/finance/bill/{billCode}`**（单笔账单全量详情，包含 **6 大结构区块**）：
  - `bill`（73 字段：在汇总字段外补齐 `counterparty` / `counterpartyId`、退费银行 `bankCardNumber` / `bankId` / `bankName`、`surplusTradeDate`、`badDebtRemark`、`isCollection` 催收标识、`isDelete`）。
  - `billItemList[]`（**44 字段费用子行**）：按 `billItemType` -> `billItemSubType` -> `billItemSunType` 三级分类，精细区分应付/实付/各类减免抵扣字段：**`couponMoney`（代金券抵扣）、`earnestMoney`（定金抵扣）、`arrearsMoney`（结转欠款）、`discountMoney`（优惠减免）、`rentFreeMoney`（免租抵扣）、`unfinanceMoney`（未入账抵扣）、`lateMoney` / `reductionLateMoney`（滞纳金与减免）、`deductionBillMoney`、`costBearingParty`（费用承担方）**！
  - 关联数组：`pictureList`（票据凭证图）、`collectionList`（催收记录）、`profitsList`（**利润分成归属**）、`meritsList`（**员工绩效归属**）。
- **`GET /web/api/v4/finance/bill/item?encryptedData=...`**（明细列表模式，**51 字段**）：在单据字段基础上平铺展示 `billItemCode`, `itemTradeType`, `itemTradeDate`, 三级费用科目及实收付拆解，与前端 `listType=98` 明细列一一对应。
- **`GET /web/api/v4/finance/bill/item/type?scene=1`**：返回财务场景下的 4 大标准化关联字典树（`56` 房东其他扣款 `tradeType=1`、`57` 租客其他付费、`102` 支付房东其他费 `tradeType=2`、`104` 水电缴费项目含 `hot_water_fee`）。

### 5.2 实收付资金流水引擎（`GET /web/api/v4/finance/flow?encryptedData=...`）

- 现网单账套已沉淀 **214,074 条流水**，单条流水实体包含 **77 个字段** + 内嵌核销子项 **`itemList[]`（31 个字段）**：
  - **流水与外部支付通道**：`serialNumber`、`method` / `methodName`（收支方式）、`accountId` / `account`、`outTradeNo`（微信/支付宝/银行第三方交易单号）、`merchantNo`（收款商户号）、`ledgerStatus`（分账状态）。
  - **四级财务审核状态链**：`audit`/`auditorId`（财务初审）、`review`/`reviewerId`（财务复核）、`cashier`/`cashierId`（出纳确认）、`finalAudit`/`finalAuditorId`（终审锁定）。
  - **三方服务费与关联结转**：`companyService`, `tenantService`, `payeeService`, `companyArrears`, `otherArrears`, `coupon`, `earnest`, `entrustStatus`（代付回写状态）、`invoiceNo` / `hbfInvoiceStatus`。
- **静态恢复的账务写/核销核心接口**（来自 `app.77ecc720.js`）：`POST /web/api/v4/finance/bill/trade/{billCode}`（单笔收/付款确认）、`POST /web/api/v4/finance/bill/trade/batch`（批量生成流水）、`POST /web/api/v4/finance/bill/resetToUnTrade`（反平账/冲正回退未收付态）、`POST /web/api/v4/finance/bill/collection[/sms[/batch]]`（催收）、`POST /web/api/v4/finance/qrcode/toQrCodeBill/{payFlowNo}`（扫码收款入账）。

---

## 6. Clean-Room 领域建模建议与已知缺口（Unknowns）

### 6.1 架构启发（面向 `mengine-rental`）

1. **账单与流水分离 + ES 异步宽表检索**：账单主表专注会计分录与周期锁定，复杂多条件筛选与模糊搜索下沉到 ES 宽表并暴露同步完成标志，避免高压事务库慢查询。
2. **交易金额拆解链规范化**：参考 `entrust` 将一笔出款拆为 `shouldAmount -> platformFee -> channelFee -> finalNetAmount` 并双向绑定 `financeId`，保障对账平账严格闭合。
3. **科目三级字典与核销抵扣字段独立建模**：将代金券、定金抵扣、免租抵扣、违约金减免、分账服务费与 `costBearingParty` 设为可追溯分录字段，辅以四级审核态确保不可篡改审计追踪。

### 6.2 当前未观测项（Unknowns）

- **收支计划与欠费明细行样本字段**：当前账号下 `getArrearageList` 与 `getPlanList` 返回为空数组 `[]`，仅确认了统计汇总字段与筛选入参契约。
- **线上写操作实测报文**：因严格只读未触发实际收付款平账、反核销冲正或批量代付提交 POST 报文（路径已由静态 JS 确认）。
