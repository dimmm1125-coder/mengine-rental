# 07 组织架构、RBAC 权限与系统配置域（Org, RBAC & System Settings）Clean-Room 领域分析

## 1. 取证元数据与覆盖范围

- **取证 Evidence ID**：
  - **批次 07a（组织、人事、权限与字典）**：`ev_17dd6ae6c8efd040067b3f6e9f97532a6a557e4f8917a19579a9ee3f9aeb9bc0`（`evidence/07a-org-rbac-bundle.json`，`events.retained=486`, `dropped=4` 仅涉及静态 CSS `/static/css/models.css`）
  - **批次 07b（合同、支付、短信、黑名单与回收站）**：`ev_16d6d20799355a453f28b7ef231a31dd6972542fb6b7245f9ee9eb734c438c57`（`evidence/07b-settings-bundle.json`，`events.retained=195`, `dropped=0`）
  - **二期 RBAC 权限树与组织树深采**：`ev_d9038ec3bfb04926b4f067a8023cff5332f86a30d7aacbe7e4b91881acbf2446`（`evidence/08c-approval-rbac-bundle.json`，`position/{id}`、`position/permission`、`dept/tree/-1`）+ 静态分片 `66822.77a9ade7.chunk.js`、`57898.3b9201c5.chunk.js`、`08-static/app.77ecc720.js`
- **采样与净室脱敏声明**：严格只读跳转以下 9 个组织与系统配置路由，**所有商户号、AppID、公钥私钥、二维码链接、企业真实名称、银行账号、短信签章或实体案例内容均已在分析与文档阶段完全剔除**，仅保留协议契约、数据结构与业务字典体系：
  1. `#/system-settings/permission`（权限与职位管理）
  2. `#/system-settings/store-front`（店面管理，内嵌 `/web/store/storeList`）
  3. `#/human-resource/personnel`（人事与员工档案/考勤薪酬）
  4. `#/system-settings/dictionary`（系统字典与物业区域管理，内嵌 `/web/dic/list`）
  5. `#/system-settings/contract`（电子签约通道、企业账户配额与合同模板）
  6. `#/system-settings/payment`（支付商户、企业钱包与分账设置）
  7. `#/system-settings/short-message`（短信通知模板中心）
  8. `#/system-settings/tenant-blacklist`（租客黑名单）
  9. `#/system-settings/recycle-bin`（房东/房源回收站）

---

## 2. 组织架构、门店聚合与人力资源域（07a）

### 2.1 RBAC 职位权限与 16 维精细数据范围（`#/system-settings/permission` + `08c` 补采）

- 权限围绕**职位（Position）**组织而非纯平铺 Role：
  - 列表：`GET /web/api/v3/company/position?pageNum=1&pageSize=11`；待分配资产人数：`GET /web/api/v3/user/assign/count`。
  - **单个职位完整授权包（实测 `GET /web/api/v3/company/position/{id}`）**与 **全局权限树（`GET /web/api/v3/company/position/permission`）**：
    1. **两级功能菜单 + 细粒度操作码树 `menuList[]`**：顶层固定包含 **10 大模块**（`64 home_page_manage`、`15 lease`、`68 2(财务)`、`120 approval_center`、`10754 treaty_contract`、`91 attendance`、`97 weixin_manage`、`144 other_service`、`71 statistics`、`1 system_code`），子菜单挂载 `permission` 对象，内嵌动作数组 `permissions[]: {authorityId, authorityName, authorityUrl, operType, isCheck, isAuth, isPositionAuth, isSpecialAuth, isCompanyAuth, isApplyAuth, authCode}`。
    2. **房源精细化数据范围对象 `visibleRangeData`（16 个跨店/跨组房态控制开关）**：
       - 本人/组范围：`viewRefineDataMode`, `canSeeStoreGroupInfos[]`, `canSeeOtherDepositStatus`, `canSeeOtherTreatCheckOut`, `canSeeOtherTreatBarter`, `canSeeOtherTreatSublease`, `canSeeRoomIsFreeze`；
       - 跨店可见矩阵：`otherStoreGroupInfos[]`, `otherStoreNotRented`, `otherStoreOneselfDepositStatus`, `otherStoreOneselfAlreadyRented`, `otherStoreOneselfAlreadyReceived`, `otherStoreOtherTreatCheckOut`, `otherStoreOtherTreatBarter`, `otherStoreOtherTreatSublease`, `otherStoreRoomIsFreeze`（直接驱动 `02` 房态统计接口中的跨店子态权限裁决！）。
  - **部门与员工混合组织树**：`GET /web/api/v3/staff/auth/org/dept/tree/-1` 以节点字段 `elementType` 区分部门（`deptInfo`）与在职员工（`staffInfo`）递归挂载 `children[]`。
  - **静态分片补充（RBAC / HR / 巡房管理）**：来自 `app.77ecc720.js`、`66822`、`57898` 分片——职位创建/合并/交接 `POST /v3/company/position`、`POST /v3/company/position/merge`、`POST /v3/company/position/{id}/user/transfer[/delete]`、`POST /v3/company/dept`；离职资产交接 `POST /oa/user/quit/changeUser`、发薪结算 `POST /oa/settle/addPaySalary`、巡房规则与记录 `/v3/patrol/house/{rule|record}/*`。

### 2.2 多级门店与实时房源资产汇总（`#/system-settings/store-front`）

- 主接口 `GET /web/store/getStoreList`（43 个字段，配合城市筛选 `POST /web/store/getCityList`）：
  - **组织树属性**：`companyId`, `cityId`, `cityName`, `name`, `grouping`, `groupingStatus`（大区/片区/分组模式）, `storeManagerId`, `defaultGroupId`, `isAdminStore`（总部/直营管理店标记）, `storeSort`。
  - **门店级实时经营指标**：`staffCount` / `inCount` / `levaeCount`（人效编制）、集中式/整租/合租各态房源套间数与可租空置数（`focusHouseCount`, `wholeHouseCount`, `jointHouseCount`, `noRe*HouseCount`, `reserveHouseCount`, `cotenant`）、线下微信收款待核销日志计数 `wechatPayLogCount`。

### 2.3 人力资源：档案、扣款、考勤与分段发薪（`#/human-resource/personnel`）

- **员工全量统计与档案（`GET /web/api/oa/user/statistics` + `GET /web/api/oa/user/getList`）**：
  - 司龄分段人数、男女比例、年龄分布（`lessThanThirtyAgeCount` / `thirtyToFortyAgeCount` / `averageAge`）。
  - 员工档案 33 字段：工号 `userNumber`、部门与职务（`deptId`, `position`）、最高学历、入转调离期限（`isRegularWorker`, `startTime`, `endTime`, `limitYear`/`Month`, `workingYears`, `leaveTime`/`leaveCause`）、基本与试用薪资（`salary`, `probationSalary`）、引荐人 `referrer`、档案完整度百分比 `dataIntegrity`。
  - 支持自定义列 `loadCustomListByUser/20`。
- **员工绩效扣款、考勤与分段发薪引擎**（点击前即预拉取参考员工半年明细结构）：
  - `GET /web/api/oa/user/deduct/countByHalfAYear/{userId}`（近 6 个月违纪/业务扣款次数）
  - `GET /web/api/oa/user/attendance/{userId}/totalDay/halfAYear`（按月事假 `casualTotalDayByMonth` / 病假 `sickTotalDayByMonth`）
  - `GET /web/api/oa/user/salary/salaryByHalfAYear/{userId}`（**48 字段薪资结算模型**）：支持 `payOffFrequency`（一薪分 **3 批发放** `firstPay`/`secondPay`/`thirdPay` + 比例/日期 + `firstDebtMoney`/`secondDebtMoney`/`thirdDebtMoney` 欠款抵扣核销），包含基本工资 `baseSalary`、提成 `deduct`、借款 `borrowMoney`、五险一金 `insurance`、个税 `tax`、实发 `realSalary` 与审复 `audit`/`review` 状态。

### 2.4 全局业务字典树（`#/system-settings/dictionary`）

`GET /web/dic/find/ztree/data` 返回 **7 大分类树、共 29 个底层业务字典编码**，是全系统动态下拉与业务分类的单一真相来源：

| 一级分类 (`dicMenuId`) | 子级字典编码 (`code`) 与中文名称（含实测 `id`） |
| :--- | :--- |
| **房东字典** (`185`) | `housing_other_withdraw`(56 房东其他扣款)、`housing_cover_other_withdraw`(102 支付房东其他费)、`housing_other_info`(58 房东其他信息)、`house_type`(59 房屋类型) |
| **租客字典** (`186`) | `tenants_other_cost`(57 租客其他付费)、`tenants_other_deposit`(114 租客其他押金)、`coupon_name`(54 代金券名称)、`tenant_checkout_type`(116 租客退房类型)、`tenants_other_info`(55 租客其他信息) |
| **租赁字典** (`187` + 储备/合租子菜单) | `source_of_channel`(53 渠道来源)、`renovation_progress`(60 装修进展)、`broadband_service_provider`(67 宽带服务商)、`follow_up_mode`(62 跟进方式)、`house_tag`(127 房间特色标签)、`demand_type`(105 需求户型)、`joint_room_type`(44 合租房型) |
| **财务字典** (`192` + `流水账` 子菜单) | `income_expend_method`(36 收支方式)、`income_classify`(37 收入种类)、`expend_classify`(38 支出种类)、`water_electric_gas`(104 水电缴费项目)、`company_other_income`(122 其他收支项目)、`financial_institution`(61 金融机构) |
| **维修保洁** (`195`) | `cleanup_type`(109 保洁类型)、`repair_type`(117 修理类型) |
| **微信字典** (`196` + `房东加盟` 子菜单) | `landlord_join_state`(112 加盟方式)、`landlord_join_progress_result`(113 跟进结果) |
| **其它字典** (`198` + `出门管理`/`库房管理` 子菜单) | `register_return`(103 出门种类)、`storage_goods_type`(107 库房物品种类)、`storage_goods_source`(108 库房物品来源)、`storage_name`(106 库房名称) |

- 配套物业楼盘字典：`POST /web/property/getCityOrArea` + `/web/property/getAreaPropertyPage`。

---

## 3. 商业化配额、电子签约、支付分账与风控配置（07b）

### 3.1 SaaS 租户配额与商业化计费包（`GET /web/api/v3/home/page/system/my/account/info`）

60 个字段勾勒出完整的公寓 SaaS **资源配额包 + 消费流水（`consumptionVOS`）商业化体系**：
- **租户有效期与功能总开关**：`useStartTime`, `useEndTime`, `intervalDay`（剩余天数）；模块级授权标识：`weChat`, `payment`, `applet`, `landlordPay`。
- **9 类按量消耗配额桶（已购总量 vs 已用 vs 剩余）**：
  1. 房源间数额度（`housingNum` / `alreadyHousingNum` / `surplusRoom`）
  2. 短信条数额度（`smsNum` / `alreadySmsNum` / `surplusSms`）
  3. 电子合同份数（`electronicsContract` / `alreadyContract` / `surplusContract`）与第三方合同份数（`thirdContract` / `surplusThirdContract`）
  4. 图床空间配额（`imageNum` / `alreadyImageNum` / `surplusImage`）
  5. 人脸识别次数（`faceRecognitionTimes` / `surplusFaceRecognition`）
  6. 实名认证次数（`certTimes` / `surplusCert`）
  7. 房源视频额度（`roomVideoNum` / `surplusVideo`）
  8. 实名/流动性申报查验次数（`buyReportPerson` / `surplusReportPerson`）
  9. 开票主体授权数（`buyInvoiceSubject` / `surplusInvoiceSubject`）

### 3.2 合同模板与双引擎电子签章（`#/system-settings/contract`）

- **电子签对接状态**：`GET /web/api/v3/sys/contract/electronics/view`
  - **慧签约（`hqy` + `hqyManyList`）**：支持单企业默认主体与多企业主体（按 `store`/`storeIds` 映射不同营业执照主体及 `accountId`）。
  - **上上签（`bestsignSealType`, `bestsignUser`, `bestsignPapers`）**：与 `cert` CA 证书体系并存（对应 `00-public-recon.md` 分片 `32867`）。
- **标准/非标准合同模板库**：`GET /web/api/v3/sys/contract/standards?type=2&pageNum=1&pageSize=9`
  - 25 个字段：`businessType`, `contractType`, `contractName`, `templateName`, `contractStore`, `houseType`（关联字典 `house_type`：毛坯房/简装房/改装房/精装房）, `subjectNum`, `trustType`（托管类型）, `contractCategory`, `contractSubjectId`, `qrcodeUrl`, `sealUrl`。

### 3.3 支付商户、钱包与分账引擎（`#/system-settings/payment`）

- `GET /web/api/v3/pay/config/list?pageNum=1&pageSize=10`（35 字段数据结构，具体商户敏感值已完全屏蔽）：
  - **母子商户与门店路由**：`merchants_mother`、`merchants_son`、`storeIds`/`storeNames`、`contractSubjectId`。
  - **多渠道收银授信**：`wechatAuthStatus`、`alipayAuthStatus`、`isCredit`（信用租/芝麻信用类接入标记）、`rate`（手续费率）。
  - **企业钱包四维余额账户**：`balance`（总余额）、`able_balance`（可用余额）、`freeze_balance`（冻结余额）与在途待结算三元组 `settling_balance` / `settling_able_balance` / `settling_freeze_balance`。
  - **清分与监管控制**：`isLedger`（分账启用）配合 `GET /web/api/v3/pay/config/set` -> `{isSeparation, isLedgerMerchant, isCreditUse, walletOnlineState}` 与 `GET /web/api/v3/pay/config/is/jianxin`（建行/建信清分通道标记）。

### 3.4 短信触发引擎、租客黑名单与房源回收站

1. **事件驱动短信中心（`#/system-settings/short-message` -> `GET /web/api/sms/company/page`）**：
   - 共 50 条企业模板（22 字段：`modelName`, `onlyCode`, `parentModular`, `childModular`, `triggerMode`, `isStart`, `testState`）。
   - UI 支持 `预览`、`修改`、`还原`、`模拟发送`。已观测 3 种触发模式（`triggerMode` `1`/`2`/`3`），串联全业务域事件：`在线签约`（邀请签约/短信签约）、`财务`（账单通用催收）、`智能电表`（以电控水/低电量断电）、`智能水表`（低水量提醒/低水量断水）、`预约看房`、`租客退房`（在线签字）、`微信`（微信建议）、`储备房源`。
2. **租客风控黑名单（`#/system-settings/tenant-blacklist` -> `GET /web/api/lease/v1/tenant/blacklist`）**：
   - UI 列：姓名、手机号、证件类型、证件号码、性别、添加黑名单原因、添加人、添加时间；支持添加黑名单与批量移除（当前演示库列表为空 `[]`）。
3. **房东退房与房源回收站（`#/system-settings/recycle-bin` -> `GET /web/api/recycle/landlord/list?businessType=2`）**：
   - 展示已解约/删除托管房东房源（列：房源编号、区域、店面、物业地址、退房时间、退房人、开始时间、到期时间、收房价格），用于防误删恢复与历史追溯（当前返回 `[]`）。

---

## 4. Clean-Room 领域建模建议与已知缺口（Unknowns）

### 4.1 架构启发（面向 `mengine-rental`）

1. **租户用量账本（`QuotaLedger`）与核心功能解耦**：把房源间数、电子合同、实名认证、短信条数抽象为统一配额桶服务，避免业务代码中散落硬编码计费逻辑。
2. **RBAC 明确分离“功能权限树”与“房源数据范围（DataRange）”**：职位除控制 `menuList`/`authCode` 外，应一等公民建模“按组织树/门店/责任人/协同组查看房源与账单”的数据隔离策略，并内建在职员工离职资产交接工具（批量转移）。
3. **电子签与支付通道支持“按门店/按签约主体路由”**：长租企业常有多个关联分公司/营业执照主体及多个微信/支付宝子商户，不能假设“一租户一商户、一租户一公章”。

### 4.2 当前未观测项（Unknowns）

- **已解决项**：单个职位详细授权结构 `menuList[]`、全局 10 大一级权限树（`company/position/permission`）、16 维精细化跨店房源可见范围 `visibleRangeData` 与部门员工混合组织树（`dept/tree/-1`）均已于 `08c` 抓包补齐。
- **剩余未观测项**：黑名单与回收站当前演示库返回空列表 `[]`；所有真实商户密钥、认证二维码、电子签企业营业执照号与具体短信正文内容按安全规则严格屏蔽；线上写操作（合并职位、批量转移、保存支付商户配置）未实际触发提交。
