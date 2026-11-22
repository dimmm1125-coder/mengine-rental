# 02 - 全房通房源、房态与房间配置领域模型

> **脱敏与洁净说明**：本文档仅沉淀三类业态（集中式、整租、合租）的统一架构、接口契约、可配置列字典、操作状态矩阵与默认业务参数，所有数据均为类型化与脱敏描述，不包含任何真实物业地址、租客信息或房源明细。

---

## 一、证据来源与覆盖说明

| 采集项 | REA Evidence ID | 本地证据文件 | 覆盖与局限性 |
| :--- | :--- | :--- | :--- |
| 集中式/整租/合租只读串联抓包 | `ev_482d77a3d4effe3074a5e61ef95a936ef1a2981b6953d412eb76f235604e572d` | `evidence/02-property-bundle.json` | 串联访问 `#/renting/centralized-house`、`#/renting/exclusive-house`、`#/renting/shared-house`，捕获 109 个 XHR，覆盖全部统计、列配置、视图筛选、操作矩阵与业务默认配置接口 |
| 二期只读详情与密文还原补采 | `ev_2ff7a77f3eba351a127e69b5e9df0a4e775bffe3b4370960dc40e66d0f10b5f6` | `evidence/08a-details-bundle.json` + `08-static/app.77ecc720.js` | 恢复前端 AES-128-CBC + PKCS7 `encryptedData` 传输加解密机制，并在内存解码还原整租（`businessType=2`）与合租（`businessType=3`）`room/list` 全量 191 字段结构 |
| 房态业务分片静态代码对照 | `ev_d14b5e11641d1284a90b17296f13a243cdd3ead8e3ff0e6605fa310045412b07` | `evidence/00-spa-app-only/` | 补齐 `shared` / `exclusive` / `centralized` 分片内的房态图、房源详情与房间编排端点 |

---

## 二、核心业态统一抽象：`businessType` 与 `listType`

全房通通过单一 `businessType` 枚举统一驱动集中式、整租、合租三大房源形态，底层共用同一套**动态列表视图（`list-view`）+ 动态列配置（`list-config`）+ 状态驱动操作矩阵（`list-action`）+ 默认业务规则（`sets/default`）**引擎：

| 业态名称 | `businessType` | SPA 路由 | 对应列表配置 `listType` |
| :--- | :--- | :--- | :--- |
| **集中式公寓** (`focus`) | `1` | `/spa/#/renting/centralized-house` | `2` |
| **整租** (`whole` / `exclusive`) | `2` | `/spa/#/renting/exclusive-house` | `40` |
| **合租/分散式** (`joint` / `shared`) | `3` | `/spa/#/renting/shared-house` | `31` |

> 注：在统计口径上（如首页出租率与空置预警），`businessType=4` 表示全业态汇总视图。

---

## 三、已观测 API 清单（房态列表与初始化）

### 1. 房源/房间列表与统计
- **`GET /web/api/v3/room/list?encryptedData=<密文>`**
  - **AES-128-CBC 传输加密机制（来自 `app.77ecc720.js` 模块 `11951`）**：核心房源/房间列表及另 16 个核心查询接口（前端 Axios 允许清单 `F`，涵盖 `/v3/housing`、`/v3/room/list`、`/lease/v1/tenant/details`、`/v3/tenant/details`、`/v3/room/diagram*`、`/lease/v1/room/bed/list`、`/v3/expend/list`、`/v3/income*`、`/v4/finance/bill*`、`/v4/finance/flow*`）均采用 **AES-128-CBC + PKCS7 填充 + Base64 编码** 对查询参数与响应 `data.encryptedData` 双向封装（仅在本地内存解码还原结构，不在文档中保存密钥/IV字面量）。
  - **解码请求入参（`businessType=2|3`）**：`{businessType, housingId, roomNumber, pageNum, pageSize, includeWaterMeterBinding}`。
  - **解码响应全量实体字段（汇总整租 `count=160` 与合租 `count=887` 实测样本，共 191 字段）**：
    - **房源与房间空间**：`id`, `housingId`, `cityId/Name`, `storeId/Name`, `groupId/Name`, `houseArea`, `propertyAdrrId/propertyAdrr`, `houseCode`, `building`, `unitName`, `doorNumber`, `houseDoor`, `roomNumber`, `childRoomNumber`, `parentId`, `floorNum`, `bedRoom/livingRoom/kitchen/bathRoom`, `insideSpace`, `orientation`, `singleBathroom`, `balcony`, `airConditioner`, `roomConfig`, `configIds`, `focusJointMode`, `isDefaultRoom`。
    - **智能硬件挂载与水电欠费风控**：`hasDoorLock` / `lockType`、`hasElectricityMeter` / `electricityType`、`hasWaterMeter` / `waterType` / `coldWaterType` / `hotWaterType`；水电气余额预警维度 `wegBalanceMoney`、`wegFirstDebtDate`、`wegStatus`、`wegPostpaidStatus`、`wegArrearsDay`。
    - **定价、租期与收付周期**：`joePrice`（收房底价）、`lowprice` / `pricingMoney`、`pricingType`/`List`、`leasePrice`、`depositMoney`、`emoneyStatus`、`earnestPrice`、`leaseStarttime`/`leaseEndtime`、`hostingCreateTime`、`limitYear/Month/Day`、`totalYear/Month/Day`、`giveDays`、`vacantDay` / `cumteVacancyDay`、`stagesType`、`latelyArrearsDate/Type/Day`（最近欠费时间与天数）、`latelyIncomeDate/Type/Day`（最近待收日与天数）。
    - **租客、合同审核与房态流转标志**：`isLease`、`tenantId`、`beforeAuditStatus` / `afterAuditStatus`、`isFreeze`、`burnHouseStatus`（烧房预警）、`dirtyHouse`、`isConfigure`、`repairCount`、`cleanupCount`、`treatCheckOut` / `treatSublease` / `treatBarter` / `treatRenewal`、`customerBaseInfoType`、`checkingType`。
    - **19 项行级字段查看脱敏权限**：`viewIdCard`, `viewHostingCreateTime`, `viewTenantsOtherPhone`, `viewHouseJoePrice`, `viewTenantsHelperName`, `viewTenantsName`, `viewTenantsChannelDicName`, `viewTenantsContractNature`, `viewLeaseStarttime`, `viewTenantsPhone`, `viewTenantsSalesmanName`, `viewTenantsPaymentMethodName`, `viewLimitContract`, `viewGiveDays`, `viewLeaseEndtime`, `viewEarnestTenantName`, `viewLeasePrice`, `viewTenantsDepositMoney`, `emoneyStatus`。
- **`GET /web/api/v3/room/statistics?businessType={1|2|3}&housingId=&roomNumber=&id=`**
  - 返回当前筛选口径下的核心统计汇总：
    - 金额类：`depositMoney` (str)、`leasePrice` (str)、`totalProfit` (str)、`otherDepositMoney` (str)
    - 房间计数：`totalCover` (int)、`totalRoomCount` (int)、`unLeasedRoomCount` (int)、`leasedRoomCount` (int)、`selfCount` (int)、`otherCount` (int)
    - 跨店/子状态计数：`otherStoreOneselfAlreadyRented`、`otherStoreOneselfDepositStatus`、`otherStoreOtherTreatCheckOut`、`otherStoreOtherTreatBarter`、`otherStoreOtherTreatSublease`、`otherStoreRoomIsFreeze`、`otherStoreUnLeaseStatus`
- **房态图模式与折叠配置**：
  - `GET /web/api/v3/room/show-type/{1|2|3}`（房态展示模式：列表 vs 房态图等，返回 `int`）
  - `GET /web/api/v3/room/getFlodSet/1`（房态折叠设置，返回 `bool`）
  - `GET /web/api/v3/focus/room/gridCode/view`（集中式网格编码视图开关，返回 `bool`）
  - `GET /api/focus/room/type/1?businessType=1&includeProjectRoomType=true`（集中式房型列表）
  - 静态分片另见图形态房态图接口：`GET /v3/housing/diagram`、`GET /v3/room/diagram/joint`、`GET /v3/housing/statistics/housing_count`、`GET /v3/room/room_count`。

### 2. 动态视图、筛选器与列字典（`list-view` / `list-config`）
- **`GET /web/api/v3/list-view?listType={2|40|31}`**
  - 支持用户保存个人视图（`personalViews`）与企业视图（`companyViews`），默认视图固定置顶 4 个检索条件：`searchStoreIds`（店面）、`specialSearch`（状态/特殊筛选）、`housingNumber`（房源编号）、`staffSearch`（业务人员）。
- **`GET /web/api/v3/list-config?listType={2|40|31}`**
  - 支持行高（`rowHeight`）、列显隐（`visible`）、冻结列（`frozen` / `fixedFrozen`）、列宽（`width`）与排序（`sort`）自定义。
  - **后端下发的完整业务字段字典（汇总三大业态，共 34+ 核心列）**：
    - **资产与空间属性**：`house_code`（房源编号）、`house_area` / `house_area_name`（区域）、`store_name`（店面）、`property_address` / `property_adrr_name`（物业地址）、`door_number`（门牌号）、`room_number`（房间号，合租特有）、`huxing`（户型）、`room_type`（房型）、`measure_area` / `inside_space` / `room_inside_space`（建筑面积/套内面积）、`orientation`（朝向）、`bathroom`（卫生间）、`balcony`（阳台）、`air_conditioner`（空调）、`decoration_state`（装修状态）、`broadband`（宽带）、`equipment` / `abroad_lock_type` / `Intelligent_device`（智能设备）
    - **定价与收房成本**：`joe_price`（收房价格）、`lowprice` / `floor_price`（底价）、`price` / `pricing_money`（定价）、`house_price` / `tenant_lease_price`（出房价格）
    - **租约与租客摘要**：`tenants_name` / `tenant_name`（租客姓名）、`phone` / `tenant_phone`（联系电话）、`sex`（性别）、`age`（年龄）、`deposit` / `tenant_deposit_money`（押金）、`emoney_status` / `mortgage_price`（定金）、`start_time` / `tenant_lease_starttime`（开始时间）、`expiry_time` / `tenant_lease_endtime`（到期时间）、`give_days`（赠送天数）、`lease_term` / `contract`（租赁期限）、`total_term` / `total_year` / `lative_vacancy`（累计租期）、`payment_method` / `tenant_payment_method`（缴费方式）、`contract_nature` / `tenants_contract_nature`（合同性质）
    - **运营、风控与合规状态**：`salesman` / `tenant_salesman_name` / `salesman_name`（业务人员）、`house_tag`（特色标签）、`housing_promotion` / `electricity_type`（房源推广）、`vacant_day` / `room_extend`（空置期）、`examine`（审核状态）、`checking_type`（房源核验状态）

### 3. 标签、审核与备案前置检查
- `GET /web/api/lease/v1/house/tags/1/{1|2|3}`（房源特色标签字典）
- `GET /web/api/v3/room/get/reserve/approve`（拿房审核开关：`{ reserveApprove: int }`）
- `GET /web/api/v3/common/audit/status`（全局前置审核开关：`{ tenantsBefore, tenantsAfter, housingBefore, housingAfter }`）
- `GET /web/api/v3/tenants/export/chengdu-filing/available?businessType={2|3}`（地方住建备案导出可用性开关）

---

## 四、房间状态机与操作权限矩阵（`GET /web/api/v3/list-action`）

从界面筛选栏（`全部 / 可租 / 已定 / 冻结 / 未租 / 已租 / 已到期`）、统计接口及 `list-action`（区分 `listType=1` 未租房源 vs `listType=2` 已租房源）中，可完整还原全房通的**房间核心生命周期状态与可执行动作矩阵**：

### 1. 房间状态维度
- **出租主状态**：未租（空置可租）、已定（已交定金锁定）、已租（在租中）、已到期（租约到期未退/未续）
- **运营控制标志（可叠加或独立限制出租）**：冻结（`freeze_room`）、配置中/装修中（`config_room` / `isDecoration`）、脏房（`dirty_room`）
- **退租流转子状态**（来自 `room/statistics`）：待退房（`TreatCheckOut`）、待换房（`TreatBarter`）、待转租（`TreatSublease`）

### 2. 状态驱动的操作菜单（`availableActions`）

| 操作分类 | `listType=1`（未租房间）动作码 | `listType=2`（已租房间）动作码 |
| :--- | :--- | :--- |
| **租客管理** | `register_tenant`（登记租客）、`register_deposit`（登记定金） | `register_deposit`（登记定金） |
| **账单管理** | — | `tenant_bill`（租客账单） |
| **生成合同** | — | `e_contract`（电子合同）、`paper_contract`（纸质合同） |
| **退/转/换/移/续** | — | `checkout`（退房）、`transfer`（转租）、`exchange`（换房）、`change_transfer`（原条件换房）、`renew`（续约）、`extend`（延期） |
| **代金券** | — | `first_month_coupon`（首月代金券）、`cash_coupon`（现金抵用券） |
| **维修/保洁** | `repair`（登记维修）、`clean`（登记保洁） | `repair`（登记维修）、`clean`（登记保洁） |
| **房态操作** | `dirty_room`（设为脏房）、`config_room`（设为配置）、`freeze_room`（冻结房间） | `dirty_room`、`config_room`、`freeze_room` |
| **更多操作** | `add_follow`（添加跟进）、`quick_bill`（快速做账）、`add_memo`（添加备注） | `quick_bill`、`add_arrears`（添加欠费）、`add_follow`、`add_memo`（添加备忘）、`send_sms`（发送短信） |

---

## 五、业态默认业务规则配置（`GET /web/api/v3/sets/default/{1|2|3}` 与 `sets/realname/verify/{1|2|3}`）

全房通将大量合同、押金、计费、预警默认规则按 `businessType`（1/2/3）持久化，支持公司默认与单套房源覆盖（带 `?housingId=`）：

1. **收/出房提前催缴与固定交租日**：`landlordAdvanceDay`（业主提前付款天数）、`isFixedSetValue` / `fixedDayList`；`tenantsAdvanceValue`（租客提前催租天数，如 `15`）、`isTenantsFixedSetValue` / `tenantsFixedDayList`、`tenantPaymentTimeValue`
2. **押金与违约/杂费规则**：
   - `depositSetValue` / `depositSetNum`（默认押金月数）
   - `psFeeSetValue`、`pmFeeValue` / `pmFeeModeValue`（物管费）、`preDepositFeeValue` / `preDepositFeeModeValue`（预存费）、`serviceTypeSetValue` / `serviceChargeValue` / `serviceModeValue`（服务费：`money` 或比例）
   - 默认费用科目数组 `tenantOtherFee[]`（每项含 `dicId`, `costName`, `costType`, `costMethod`, `costMoney`, `active`, `isDefault`），已观测到的标准科目：
     - `property_cost`（物管费）、`service_cost`（服务费）、`storage_cost`（预存费）、`agency_fee`（中介费）、`card_cost`（水电气卡押金）、`key_cost`（钥匙押金）、预存电费、手续费、其它收费、税费
   - 其它押金模板数组 `tenantOtherDeposit[]`
3. **风控与合规参数**：
   - `tenantAgeLimitStatus` / `tenantAgeLimitLessValue` / `tenantAgeLimitGreaterValue`（租客年龄限制）
   - `houseContractExpireSetValue` / `tenantContractExpireSetValue`（合同即将到期提前预警天数，如 `"1,30"`）
   - `alignLandlordSetValue`（租客合同到期日对齐业主合同）
   - `burnHouseValue` / `burnHouseDay` / `riskHouseDay`（烧房/风险房源天数阈值）
   - `vacantMapHouseFreezeValue`（空置率计算是否含冻结房）
   - `certificateInfoWatermarkValue`（证件水印）、`downLoadTypeValue`（合同下载格式，如 `word`）、`projectRoomTypeEnabled`（集中式房型模式开关）、`doorNumberValue`（门牌生成规则）
4. **实名与人脸核验策略（`sets/realname/verify/{businessType}`）**：
   - `realNameValue`（租客实名）、`cohabitValue`（同住人实名）、`houseRealNameValue`（房东实名）
   - `tenantFaceVerificationValue` / `landlordFaceVerificationValue` / `userFaceVerificationValue`（三方人脸识别核验开关）

---

## 六、待确认项（Unknowns）

- **已解决项**：原未知的 `/web/api/v3/room/list` `encryptedData` 请求与响应实体结构，已在二期（`ev_2ff7a77f...`）通过内存 AES-128-CBC 解码还原整租（`businessType=2`）与合租（`businessType=3`）全部 191 个字段。
- **剩余待确认项**：当前演示账号下集中式公寓（`businessType=1`）房源数为 `0`，集中式 `room/list` 真实非空行样本及单套房源新建/编辑表单（`POST/PUT` 写载荷）与 `house_detail` 抽屉中部分细分枚举值尚未通过线上写入触发确认。
