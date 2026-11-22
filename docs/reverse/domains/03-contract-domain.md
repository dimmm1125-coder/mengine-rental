# 03 租客与合同域（Contract, Reservation & Enterprise Lease）Clean-Room 领域分析

## 1. 取证元数据与覆盖范围

- **取证 Evidence ID**：
  - 一期列表抓包：`ev_a5965033db1200b02979b539406076aef2b96a0524d08b1c99ec8dd4bb75f175`（`evidence/03-contract-bundle.json`，`events.retained=518`, `dropped=2` 仅涉及静态 CSS `models.css` 与 `vendors.*.js`）
  - 二期详情与分片补采：`ev_2ff7a77f3eba351a127e69b5e9df0a4e775bffe3b4370960dc40e66d0f10b5f6`（`evidence/08a-details-bundle.json`，实测 `housing/detail`、`tenant/detail`、`checkout/basic` 与静态分片 `47460`/`25905`/`83130`/`app.77ecc720.js`）
- **采样方式**：基于已认证 Chrome 会话（`?_p=2`）只读跳转以下 5 个 SPA 路由，未触发任何新增、编辑、删除、签约或状态变更写操作：
  1. `#/contract-management/tenant-contract-managemen`（租客合同列表，对应菜单“租客合同”）
  2. `#/contract-management/housing-contract-management`（房东/托管合同列表，对应菜单“业主合同”）
  3. `#/renting/reserved-house`（预约房源 / 收房线索池）
  4. `#/renting/reserved-customer`（预约租客 / 客源 CRM，内嵌 Thymeleaf 遗留页 `/web/reserve/client/toList`）
  5. `#/contract-management/enterprise-contract`（企业客户 / 包租配租合同）

---

## 2. 核心设计模式：统一合同引擎（`treaty`）

全房通将**租客合同（`rentType=1`）**与**房东/托管合同（`rentType=2`）**收口到同一套后端契约引擎与视图配置体系：

| 业务视角 | `rentType` | 视图/列配置 `listType` | 主列表接口 | 计数接口 | 操作按钮（观察值） |
| :--- | :---: | :---: | :--- | :--- | :--- |
| 租客合同 | `1` | `99` | `GET /web/api/lease/v1/contract/treaty` | `GET /web/api/lease/v1/contract/treaty/count` | `登记租客`、行内 `查看` / `签字` / `更多` |
| 房东/托管合同 | `2` | `100` | `GET /web/api/lease/v1/contract/treaty` | `GET /web/api/lease/v1/contract/treaty/count` | `登记房东`、行内 `上传` / `签字` / `查看` / `签约` / `更多` |
| 企业包租合同 | — | — | `GET /web/api/lease/v1/customer/enterprise/list` | `GET /web/api/lease/v1/customer/enterprise/list/count` | `包租配租`、`审核设置`、`导出` |

### 2.1 `list-view` 与 `list-config` 筛选与表格列

- **租客合同（`listType=99`）固定筛选器（`filters`）**：
  - `businessType`（业务类型）、`subjectNum`（签约主体/租住人数）、`contractType`（合同类型）、`contractNature`（合同性质/种类）、`contractDateSearch`（合同起止日期范围）、`declaredType`（流动人口/治安申报状态）、`checkOutType`（退租类型）、`checkoutTimeRange`（退租时间范围）。
- **租客合同列表展示列（`columns`，共 14 项）**：
  - `storeName`(店面)、`issign`(合同状态)、`contractType`(合同类型)、`propertyAdrrName`(房源地址)、`tenantName`(租客姓名)、`phone`(租客电话)、`startTime`(合同期限)、`rentPrice`(租金)、`depositMoney`(押金)、`salesmanName`(业务员)、`businessType`(业务类型)、`notDeclared`(流动人口申报状态)、`sign_time`(签约日期)、`contractCreateTime`(生成日期)。
- **房东/托管合同（`listType=100`）固定筛选器（`filters`）**：
  - `businessType`、`contractType`、`contractNature`、`contractDateSearch`、`checkOutType`、`checkoutTimeRange`（比租客合同少了 `subjectNum` 与 `declaredType`）。
- **房东/托管合同列表展示列（`columns`，共 13 项）**：
  - `storeName`、`issign`、`contractType`、`propertyAdrrName`、`houseName`(房东姓名)、`phone`(房东电话)、`startTime`、`rentPrice`、`depositMoney`、`salesmanName`、`contractCreateTime`、`sign_time`、`businessType`。

---

## 3. 核心接口契约与数据结构（脱敏）

### 3.1 租客 / 房东合同列表与统计

1. `GET /web/api/lease/v1/contract/treaty`
   - **Query 参数**：`rentType`（`1`|`2`）、`queryType`（`0` 等状态 tab）、`pageNum`、`pageSize`、`addressKeywordMatch`、`isAccurate`（可附加视图筛选字段）。
   - **核心实体字段（共 82 个字段，已按语义归类）**：
     - **标识与关联**：`id`, `contractId`, `contractCategory`, `contractType`, `contractNature`, `businessType`, `rentType`, `templateId`, `isNewVersion`, `company/store`（`storeId`, `storeName`）, `housingId`, `roomId`, `contractUserid`, `createrId`, `salesmanId`, `salesmanName`, `housingSalesmanId`, `housekeeperId`。
     - **房源冗余快照**：`houseArea`, `houseAreaName`, `propertyAddr`, `propertyAddrName`, `building`, `unitName`, `doorNumber`, `roomNumber`, `childRoomNumber`, `houseCode`, `typeSet`, `squareType`, `focusJointMode`。
     - **签约人快照**：租客侧（`tenantId`, `tenantName`, `phone`, `subjectNum`, `customerBaseInfoType`, `enterpriseAuthPersonStatus`）；房东侧（`customerId`, `houseName`, `housePhone`）。
     - **租期与时间线**：`contractStarttime`, `contractEndtime`, `leaseStrattime`, `leaseEndtime`, `createTime`, `contractCreateTime`, `signTime`, `checkoutTime`, `nonRentalPeriodStatus`（托管合同免租期状态）。
     - **金额条款**：`rentPrice`, `depositMoney`, `leasePrice`, `joePrice`（托管/收房价差或业主底价字段）。
     - **状态与风控标记**：`issign`（签约状态）、`contractStatus`、`leaseState`、`checkOutType`、`uploadPaperFile`（纸质合同上传标记）、`declaredType`（流动人口申报状态）、`isRenewed`（是否续租）、`isFreeze`（合同冻结标记）、`roomDelete` / `houseDelete` / `isHouseCheckout`、`beforeAuditStatus` / `afterAuditStatus`、`isJump` / `jumpReason`（异常或跳过电子签原因）。
     - **行级字段脱敏权限布尔集（13 项，由后端按当前用户 RBAC 计算下发）**：
       `viewHostingEndTime`, `viewHostingCreateTime`, `viewTenantsSalesmanName`, `viewHouseName`, `viewHouseJoePrice`, `viewLeaseEndtime`, `viewLeaseStarttime`, `viewTenantsName`, `viewHouseDepositMoney`, `viewHousePhone`, `viewTenantsPhone`, `viewLeasePrice`, `viewTenantsDepositMoney`。
2. `GET /web/api/lease/v1/contract/treaty/count`
   - **返回统计维度**：
     - 通用计数：`toAllCount`, `toBeSignCount`, `signedCount`, `willExpireCount`, `expiredCount`, `moveInCount`, `leaseCount`, `houseDeleteCount`, `renewedCount`。
     - 托管/免租期维度：`nonRentalSignedCount`, `nonRentalNotStartedCount`, `nonRentalWithinPeriodCount`, `nonRentalWillExpireCount`, `nonRentalExpiredCount`。
3. `GET /web/api/v3/common/audit/status`
   - **返回结构**：`{tenantsBefore: bool, tenantsAfter: bool, housingBefore: bool, housingAfter: bool}`，控制租客/房东合同“签前审核”与“签后审核”总开关。
4. `GET /web/api/report/person-info/buy-details`
   - **返回结构**：`{buyDetailsFlag: int, buySumCount: int, surplusCount: int, alreadyCount: int}`，疑似电子签/实名身份核验等按量计费余量配额检查。

### 3.2 企业包租合同（`enterprise-contract`）

1. `GET /web/api/lease/v1/customer/enterprise/list/count`
   - **状态统计字段**：`allNumber`, `inTheContractNumber`（合同中）, `dueToExpireNumber`（快到期）, `expiredNumber`（已到期）, `rentedNumber`（已退租/已租完）, `voidedNumber`（已作废）。
2. `GET /web/api/lease/v1/customer/enterprise/list`
   - **Query 参数**：`customerState`（`0` 等）, `pageNum`, `pageSize`。
   - **列表展示列（UI 实测 15 列）**：`状态`、`企业名称`、`包租数量`、`租金(元/期)`、`押金`、`押金方式`、`缴费方式`、`合同期限`、`签约日期`、`联系人`、`联系电话`、`业务员`、`工作店面`、`审核信息`、`操作`。（当前账号列表返回空数组，单行记录详细 JSON 键未实测）。

### 3.3 预约房源（收房线索 `/renting/reserved-house`）

- `GET /web/api/v3/reserve/housing`（Query：`auditStatus`, `dataType`, `groupId`, `pageNum`, `pageSize`, `reserveHousingId`）
- `GET /web/api/v3/reserve/housing/countByMonth?myself=false` -> `{months: str[], records: int[]}`（月度收房线索趋势）
- `GET /web/api/v3/reserve/housing/countByUserSort`（收房业务员排行）
- `GET /web/api/v3/reserve/set/private`（私盘/房源保密配置）：`isShow`, `houseNumProtect`（门牌保护）, `followProtect`（跟进保护）, `ownerNameProtect`（业主姓氏保护）, `phoneProtect`, `phoneProtectType`, `privateType`, `dayValue`, `dayItem`, `singleLimitIsShow`, `singleLimitDayValue`, `circulateRemind`, `circulateRemindTime`。
- `GET /web/api/v3/reserve/set/take/room`（拿房规则开关）：`reserveSet`, `isShow`。
- `GET /web/api/customlist/loadCustomListByUser/57`（自定义列，与房态的 `v3/list-config` 属于上一代 `customlist` 体系）：包含 `decoration`, `ownerName`, `sourceChannel`, `salesmanName`, `createTime`, `plateType`（盘源公私）, `creater_name`, `followerName`, `privateKey`（钥匙）, `tradeAreaName`（商圈）。

### 3.4 预约租客（客源 CRM `/renting/reserved-customer` -> iframe `/web/reserve/client/toList`）

- `GET /web/api/v3/common/reserve-source-manager/get-preference-set`（CRM 客源偏好设置）：
  - `privateProtectSet`：公私客保护开关 `openPrivateProtectSet`, 超期提醒 `privateProtectWarnSet`/`Date`, 私客上限 `privateProtectLimitSet`/`Data`, 看房保护 `privateProtectLookSet`。
  - `entryAndRequiredSet`：字段录入显示与必填控制矩阵（`customSource`, `area`, `lease`, `worry`, `decorate`, `money`, `floor`, `job`, `limitTime` 各含 `*EntryValue` 与 `*RequiredValue`）。
  - `otherSet`：公客查看限制 `lookPublicLimitSet`, 看房必填跟进 `lookDataEntryFollowSet`, 有效客源天数 `effectiveCustomerSet`。
- `POST /web/reserve/client/list`（Request：分页、`groupId`, `purpose`, `clientState`, `clientSumame`, `fitmentRequire`, `needHouse`, `areaName`, `moneyName`, `salemanId`, `worryDegree`, `beginTime`, `endTime`, `phoneType`, `phone`, `storeIdsStr`, `followType`）：
  - **客源实体核心字段**：`id`, `createTime`, `storeId`, `storeName`, `groupId`, `clientSumame`（租客姓氏）, `title`（称谓）, `seekrentAddress`（求租地址）, `businessType`, `needHouse`（需求户型）, `minArea`/`maxArea`, `minMoney`/`maxMoney`, `clientSourceId`, `purposeId`, `worryDegree`（急切度）, `salesmanId`, `followerId`, `clientState`（客源状态）, `followUpTime`, `publicOrPrivate`（公私客标识）, `dataSource`, `roomBookInteger`, `bookRoomTime`。
- **字典接口（`GET /web/dic/findFirstDic/{code}`）实测值**：
  - `reserve_lease_purpose`（租住用途）：`自住` (`lease_ self_occupation`), `办公` (`lease_work`), `宿舍` (`lease_dormitory`), `库房` (`lease_warehouse`), `开麻将馆` (`lease_mahjong_parlor`), `开饭店` (`lease_restaurant`)。
  - `reserve_lease_price`（租金预算区间）：`1000以下`、`1000-2000`、`2000-5000`、`5000-10000`、`10000-20000`、`20000以上`。
  - `source_of_channel`（客源渠道）：`58同城`、`闲鱼`、`网上联系`、`中介介绍`、`物业或保安介绍`、`朋友或熟人介绍`、`自己主动上门`、`其他租客转介绍`、`看到我们广告`、`公众号`、`小程序`。
  - `demand_type`（需求类型）：`整租、不限` (`whole_demand`), `合租` (`join_demand`)。

---

## 4. 合同与退租详情实测结构 + 静态全流程 API（08a 补采）

### 4.1 房东/托管合同全量详情（`GET /web/api/lease/v1/housing/detail/{businessType}/{id}`，135 字段）

- **业主与打款账户快照**：`housingName`, `housingPhone`, `cardType`, `housingCard`, `transferAccounts`, `accountNumber`, `transferBank`。
- **分级收房价格与免租期拆分**：`joePrice`（月基准价）、`squarePrice`, `irregularLeasePrice`, `freeRentType`, `extendLeaseEndTime` / `extendLeaseDay`, `contractYear/Month/Day`, `vacancyYear/Month/Day`, `beforePostpone` / `befPostTime`, `addAppoint`。
- **业主应付款分期计划 `expendInfoList[]`**：`[{payCount, startTime, endTime, freeRentDay, housingMoney}]`（精确按期追踪免租期抵扣天数与应付业主租金）。
- **杂费/扣款与交割项**：`otherExpensesList[]`、`withdrawList[]`（均含 `dicId`, `costName`, `costMethod`, `costMoney`, `costType`）、`otherVo[]`、`devliveryVo[]`（资产交割清单 `businessType`, `code`, `name`, `isShow`）。
- **产权证件与备案附件**：`housingFilingInfo`（含产权人、权证号/丘权号及 9 项 `view*` 权限）、`paperTakeOverContracts[]`、`photoOfIDCardAndPowerOfAttorneys[]`、`realEstateCertificates[]`、`policyImages[]`。
- **电子签主合同嵌入对象 `contractInfo`**：`whetherRegister`, `tenantNature`, `registerType`, `contractType`, `templateId`, `legalPersonName/Type/IdCard`, `operatorName/Type`, `subjectNum`；并额外携带 **17 项 `view*` 行级字段可见权限**。

### 4.2 租客详情、退房试算与静态签退闭环接口

- **租客房间摘要与审单上下文**：`GET /web/api/lease/v1/tenant/detail/{businessType}/{roomId}` -> `{tenantName, beforeAuditSetting, afterAuditSetting, beforeAuditStatus, afterAuditStatus, tenantId}`（完整详情 `GET /web/api/lease/v1/tenant/details` 需在 AES 参数中传入 `housingId`）。
- **退房前置试算快照**：`GET /web/api/v3/tenant/checkout/basic?businessType=&roomId=&tenantsId=`（**28 字段**）：自动聚合合同押金/租金/预存费/租期、超期标识 `surplusRentFlag`、退款银行账户 (`accountType`, `accountNumber`, `transferBank`, `refundName`) 以及最近一条微信自助退房申请 (`latestApplicationId`, `latestWechatCheckTime/Reason/Type/Pictures`)。
- **静态分片恢复的核心签约/退转续写操作端点**（来自 `47460` / `25905` / `83130` / `app.77ecc720.js`）：
  - **电子签预览与发起**：`POST /web/api/contract/v1/tenant/previewContract[Html]`、`POST /web/api/contract/v1/tenant/create-contract-sign[-by-id]`、`POST /web/api/lease/v1/customer/sign`、续租 `POST /web/api/lease/v1/customer/sign/renew`、房东签章 `POST /web/api/contract/v1/housing/register/createContract`；
  - **退房结算与换房**：`GET /web/api/v3/tenant/checkout/check-unpaid`（欠费校验）、`POST /web/api/v3/tenant/checkout/make-Money`（生成结算账单）、`POST /web/api/v3/tenant/checkout`（提交退房）、`POST /web/api/v3/tenants/change/add-cache`（换房缓存提交）；
  - **企业客户包租**：`GET /web/api/lease/v1/customer/enterprise/detail/{id}`、`POST /web/api/lease/v1/customer/user/rent`、`POST /web/api/lease/v1/customer/checkout`、`GET /web/api/lease/v1/customer/fee/pay/set/{id}`。

---

## 5. Clean-Room 领域建模建议与已知缺口（Unknowns）

### 5.1 架构启发（面向 `mengine-rental`）

1. **后端行级字段权限下发**：不要在前端按角色硬编码隐藏敏感列，参考 `viewTenantsPhone` / `viewHouseJoePrice` 方案在 BFF/API 层做字段裁剪与布尔授权下发。
2. **契约与房源快照解耦**：合同列表主实体冗余保留 `propertyAddr` / `roomNumber` / `rentPrice` / `depositMoney`，确保房间后续调价、拆分或删除（`roomDelete`/`houseDelete`）时历史合同仍可独立审计。
3. **签前/签后双节点审批状态机**：将签约审批拆为 `beforeAuditStatus`（签约盖章前风控）与 `afterAuditStatus`（签约后财务/归档复核），由配置开关按需开启。

### 5.2 当前未观测项（Unknowns）

- **企业包租与预约房源单条数据响应示例**：目标演示账号下 `enterprise/list` 与 `reserve/housing` 返回为空数组 `[]`，已通过前端静态分片 `83130` 与 `68746` 补齐对应详情/操作路径，仅实测单条记录示例值和写入提交包体未执行线上写请求。
- **`lease/v1/tenant/details` 实测响应字段**：本次带参调用未传 `housingId` 触发 `code: "10100"` 参数校验（已由 `housing/detail`、`treaty` 82 字段及 `checkout/basic` 28 字段覆盖核心字段）。
