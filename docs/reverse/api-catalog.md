# 全房通（quanfangtongvip.com）核心接口契约总目录（Clean-Room API Catalog）

> **说明**：本目录汇总 `00`–`08` 全域实测捕获（只读浏览 HTTP/XHR/Iframe 报文）与核心静态分片恢复接口。所有真实凭据、Token、AES 密钥/IV、商户密钥、企业信息与个人敏感字段已全部剥离。

---

## 0. 跨代际接口规范与通用机制

### 0.1 四代 API 路由演进谱系

| 路由前缀 | 技术时期 / 服务形态 | 典型用途 |
| :--- | :--- | :--- |
| `/web/*`（无 `/api/`） | Thymeleaf + jQuery 遗留单体 | 审批中心、储备客源、欠款统计、收支计划、代付管理、店面设置、通用字典页及对应 AJAX |
| `/web/api/v3/*` | Vue SPA 主力 BFF / 网关接口 | 房态、智能硬件、组织权限、列表配置、审批开关、工作台仪表盘、电子签、支付设置、维修管理 |
| `/web/api/lease/v1/*`、`/web/api/contract/v1/*` | 微服务领域拆分接口 | `contract/treaty` 统一合同引擎、`housing/detail`、`customer/enterprise`、`house/tags`、`tenant/blacklist`、`contract-account-status` |
| `/api/v4/*`、`/web/api/v4/*` | ES 宽表检索与新一代账务统计 | `v4/finance/bill`（ES 同步+对称加密分页）、`v4/finance/bill/{billCode}`、`v4/finance/flow`、`bill-item-sun-type`、`api/v4/lease/home/income/expend/time` |

> **通用统一响应包络（实测 JSON 协议）**：`{"code": "200", "message": "操作成功", "data": <object|array|scalar>, "count": <int>}`（其中 ES/v4 列表兼带 `"total"` 字段；参数校验失败返回 `code: "10100"`；业务/上游繁忙可见 `code: "300"` 或 `"4005"`；404 返回 Spring Boot 标准 `{timestamp, status, error, message, path}`）。

### 0.2 两代动态表格引擎与已知 `listType` 索引

1. **v3 引擎**：`GET /web/api/v3/list-view?listType={id}`（筛选器视图）+ `GET /web/api/v3/list-config?listType={id}`（冻结/列宽/显隐）+ `GET /web/api/v3/list-action`（行内状态权限动作）。
2. **遗留引擎**：`GET /web/api/customlist/loadCustomListByUser/{id}`。

| 编号 (`listType` / `customlist`) | 引擎版本 | 对应业务列表页 |
| :---: | :---: | :--- |
| `listType=2` / `40` / `31` | v3 | 集中式房态 / 整租房态 / 合租房态（动作配置分 `listType=1` 未租、`2` 已租） |
| `listType=99` / `100` | v3 | 租客合同列表 / 房东托管合同列表 |
| `listType=97` / `98` | v3 | 财务日常账目汇总列 / 财务账目明细列 |
| `listType=102` | v3 | 智能硬件设备列表 |
| `listType=53` / `49` | v3 | 全渠道维修管理 / 微信自助报修 |
| `customlist=20` / `50` / `51` / `57` | customlist | 人事员工列表 / 微信投诉建议 / 微信退房转租 / 预约房源 |

### 0.3 AES-128-CBC 传输加密机制与请求风控头（来自 `app.77ecc720.js`）

- **对称传输加密（模块 `11951`）**：以下 **17 个高频列表/查询端点**（前端允许清单 `F`）将请求参数与响应 `data.encryptedData` 双向以 **AES-128-CBC + PKCS7 + Base64** 封装（仅在本地内存解码还原结构，不在文档中保留密钥/IV 字面量）：
  `/v3/housing`、`/v3/room/list`、`/lease/v1/tenant/details`、`/v3/tenant/details`、`/v3/room/diagram`（`POST`）、`/v3/housing/diagram/whole`、`/v3/room/diagram/whole`、`/v3/housing/diagram`、`/v3/room/diagram/joint`、`/lease/v1/room/bed/list`、`/v3/expend/list`（`POST`）、`/v3/income/list`、`/v3/income`、`/v4/finance/bill`、`/v4/finance/bill/item`、`/v4/finance/flow`、`/v4/finance/flow/item`。
- **公共请求风控与审计头**：Axios 全局注入 `X-Requested-With: XMLHttpRequest`、`terminal-mode: PC`、`risk-contract-version: 1`、反重放指纹头 `xcs`，以及基于当前操作注入的按钮权限追溯头 `operation-code`。

---

## 1. 认证引导、IAM 与工作台域（00–01）

| Method | Path | 用途 | 关键请求参数 / 载荷 | 核心响应结构与备注 | Evidence ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/web/check-login` | 账号密码登录 | RSA(`JSEncrypt`) 加密提交账号密码 | 成功选择 `companyList.effectiveList` 后进入 `/web/index`（仅静态观测） | `ev_a2c25e...` / `ev_523459...` |
| `POST` | `/web/check-login/sms` | 短信验证码登录 | 结合腾讯防水墙 `TCaptcha` + `/web/sms/send/{account}/QFT1000004/{ticket}/{randstr}` | 同上（仅静态观测） | `ev_a2c25e...` / `ev_523459...` |
| `GET` | `/web/qr/code/get/login` | 扫码登录二维码与确认轮询 | 配合 `.../get/login/info`、`.../login/confirm` | 支持客户端/App 扫码登录（仅静态观测） | `ev_a2c25e...` |
| `GET` | `/web/api/common/getLoginUser` | 获取登录用户、企业与全量 RBAC 码 | — | `userInfoVO`（含 `roles[]`, 能力开关）+ `userAuthorityVoList[]`（实测 1,160 条 `authCode`）；未登录返回 `302` `/login` | `ev_c88713...` / `ev_ffbe07...` |
| `GET` | `/web/api/v3/home/menu/tree` | 获取动态菜单树 | `?treeType=1` | 10 大一级模块 + 混合路由菜单树（SPA vs `/web/*`） | `ev_c88713...` |
| `GET` | `/web/api/v3/version/configs` | 企业级 Feature Flags 下发 | — | `[{configKey, configValue, appVersion}]` 灰度、锁厂商、电子签、财务开关 | `ev_c88713...` |
| `GET` | `/web/api/v3/staff/index/city/selected` | 城市与可选门店筛选树 | — | `{selectAll, cityList: [{cityId, cityName, storeList}]}` | `ev_c88713...` |
| `GET` | `/web/api/v3/company/store/group` | 按城市分组的门店与小组树 | `?isFilterView=1&isContainDelete=...` | `[{cityId, cityName, storeList}]` | `ev_c88713...` |
| `POST` | `/web/api/common/store/getStoreAll` | 获取当前可见门店平铺列表 | `{fillingOtherStoreFlag?: int}` | 返回含房源计数聚合的门店数组（43 字段） | `ev_a59650...` |
| `GET` | `/web/api/common/footprint/getUserInfo` | 员工下拉与操作人字典 | `?queryQuit=1`（含离职员工） | `[{userId, userName, positionId, storeId, ...}]` | `ev_c88713...` |
| `GET` | `/web/api/v3/dashboard/template/initial` | 工作台网格卡片动态编排 | — | 按角色返回 `cardCode`, `cardX`, `cardY`, `classification` | `ev_c88713...` |
| `GET` | `/api/v4/lease/home/income/expend/time` | 首页应收/应付资金统计 | `?incomeExpendType={1\|2}[&timeType=34]` | 财务工作台卡片统计 | `ev_c88713...` |
| `GET` | `/web/api/v3/home/boss/rent/rate` | 全业态出租率分析 | `?businessType=4` | `focus`/`whole`/`joint` 三维出租、空置、冻结、配置中统计 | `ev_482d77...` |
| `GET` | `/web/api/v3/home/boss/vacant-warning` | 房源空置天数分段预警 | — | 分天数桶空置分布与占用构成 | `ev_482d77...` |
| `GET` | `/web/api/v3/home/common/arrears/amount` | 欠费分桶统计 | `?arrearsIdentity=1&arrearType=1` | 按逾期天数分桶 | `ev_482d77...` |
| `GET` | `/web/api/v3/home/common/header-toolbar/status` | 顶栏快捷状态、提示与收款码状态 | 配合 `prompt/status`、`contract-account-status` | 全局工作台状态汇总 | `ev_c88713...` |

---

## 2. 房源与房态域（02）

| Method | Path | 用途 | 关键请求参数 / 载荷 | 核心响应结构与备注 | Evidence ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/web/api/v3/room/list` | 房态核心房间分页列表 | `?encryptedData=<密文>`（解码：`{businessType, housingId, roomNumber, pageNum, pageSize, includeWaterMeterBinding}`） | **AES-128-CBC 双向加密**：二期解码还原整租（`count=160`）/合租（`count=887`）全部 **191 字段**（含硬件挂载、水电欠费、`view*` 19 项字段脱敏权限） | `ev_482d77...` / `ev_2ff7a7...` |
| `GET` | `/web/api/v3/room/statistics` | 房态列表上方实时聚合统计 | `?businessType={1\|2\|3}&housingId=&roomNumber=&id=` | 返回 `totalCover`, `totalRoomCount`, `unLeasedRoomCount`, `leasedRoomCount`, `depositMoney`, `leasePrice`, `totalProfit` 与跨店流转子态数 | `ev_482d77...` |
| `GET` | `/web/api/v3/room/show-type/{businessType}` | 房态展示视图（列表/房态图） | `{1\|2\|3}` | 返回模式枚举 `int`（另有 `getFlodSet/{type}`、`focus/room/gridCode/view`） | `ev_482d77...` |
| `GET` | `/api/focus/room/type/1` | 集中式房型字典列表 | `?businessType=1&includeProjectRoomType=true` | 集中式楼盘房型与床位模式配置 | `ev_482d77...` |
| `GET` | `/web/api/v3/list-action` | 房间可执行动作矩阵 | `?listType={1\|2}`（`1` 未租、`2` 已租） | 下发分栏 `availableActions` 动作码（登记租客/退/转/换/续/脏房/冻结等） | `ev_482d77...` |
| `GET` | `/web/api/v3/sets/default/{businessType}` | 按业态默认合同、杂费与风控配置 | `?housingId=` 可选覆盖 | 催租天数、押金月数、`tenantOtherFee[]`、`tenantOtherDeposit[]`、`alignLandlordSetValue`、`burnHouseDay` 等 | `ev_482d77...` |
| `GET` | `/web/api/v3/sets/realname/verify/{businessType}` | 实名与人脸识别核验策略 | `{1\|2\|3}` | `realNameValue`, `cohabitValue`, `houseRealNameValue`, 三方人脸识别开关 | `ev_482d77...` |
| `GET` | `/web/api/lease/v1/house/tags/1/{businessType}` | 房源特色标签列表 | `{1\|2\|3}` | 标签树与展示配置 | `ev_482d77...` |
| `GET` | `/web/api/v3/room/get/reserve/approve` | 拿房审核总开关状态 | — | `{reserveApprove: int}`（关联储备房源审核拦截） | `ev_482d77...` |
| `GET` | `/web/api/v3/tenants/export/chengdu-filing/available` | 地方住建备案导出可用性 | `?businessType={2\|3}` | `{data: bool}`；静态分片亦见 `/v3/fgj/nanning/house-off` | `ev_482d77...` / `ev_d14b5e...` |
| `GET` | `/v3/housing/diagram`（静态线索） | 图形化房态图及房源详情与编排 | 关联 `/v3/room/diagram/joint`、`POST /v3/room/diagram`（均在加密列表 `F` 内） | 来自 `shared` / `centralized` / `app.77ecc720.js` | `ev_d14b5e...` / `app.js` |

---

## 3. 租客、客源预约与合同域（03）

| Method | Path | 用途 | 关键请求参数 / 载荷 | 核心响应结构与备注 | Evidence ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/web/api/lease/v1/contract/treaty` | 租客合同与房东合同统一列表 | `?rentType={1\|2}&queryType=0&pageNum=&pageSize=&isAccurate=` | 82 字段统一契约实体（含 13 项 `view*` 行级脱敏布尔权、免租期态、签前/后审态、`joePrice`/`leasePrice`） | `ev_a59650...` |
| `GET` | `/web/api/lease/v1/contract/treaty/count` | 合同各状态 Tab 计数统计 | `?rentType={1\|2}&queryType=0` | `toAllCount`, `toBeSignCount`, `signedCount`, `willExpireCount`, `expiredCount`, `renewedCount` 及 5 项 `nonRental*` 免租期计数 | `ev_a59650...` |
| `GET` | `/web/api/lease/v1/housing/detail/{businessType}/{id}` | 房东/托管合同全量详情 | Path 参数 `businessType`, `id` | **135 字段**：`expendInfoList[]`（分期租金与免租天数）、`housingFilingInfo`、`contractInfo`、交割项、`otherExpensesList[]`、`withdrawList[]`、17 项 `view*` | `ev_2ff7a7...` |
| `GET` | `/web/api/lease/v1/tenant/detail/{businessType}/{roomId}` | 租客房间审单摘要 | Path 参数 `businessType`, `roomId` | `{tenantName, beforeAuditSetting, afterAuditSetting, beforeAuditStatus, afterAuditStatus, tenantId}` | `ev_2ff7a7...` |
| `GET` | `/web/api/v3/tenant/checkout/basic` | 退房前置试算与自助申请快照 | `?businessType=&roomId=&tenantsId=` | **28 字段**：押金/租金/预存/退款银行信息、`surplusRentFlag`、最近微信退房申请快照 | `ev_2ff7a7...` |
| `GET` | `/web/api/v3/common/audit/status` | 租客/房东签前与签后审核总开关 | — | `{tenantsBefore, tenantsAfter, housingBefore, housingAfter}` | `ev_a59650...` |
| `GET` | `/web/api/report/person-info/buy-details` | 实名/申报查验购买余量 | — | `{buyDetailsFlag, buySumCount, surplusCount, alreadyCount}` | `ev_a59650...` |
| `GET` | `/web/api/lease/v1/customer/enterprise/list` | 企业包租合同列表 | `?customerState=0&pageNum=1&pageSize=8` | 配合 `/list/count`（6 状态计数）；静态 `83130` 补齐 `/detail/{id}`, `POST /user/rent`, `POST /checkout` | `ev_a59650...` / `83130` |
| `GET` | `/web/api/v3/reserve/housing` | 预约/储备房源线索列表 | `?auditStatus=&dataType=&groupId=&pageNum=&pageSize=` | 配合 `countByMonth`、`countByUserSort`、`set/private`、`set/take/room`；静态 `68746` 补齐公私转盘/跟进/定金写接口 | `ev_a59650...` / `68746` |
| `POST` | `/web/reserve/client/list` | 预约租客/客源筛选列表（Iframe `/web/reserve/client/toList`） | `{pageNum, pageSize, clientState, storeIdsStr, worryDegree, purpose, ...}` | 42 字段客源实体；配套 `reserve-source-manager/get-preference-set` 与 `/web/dic/findFirstDic/{code}` | `ev_a59650...` |
| `POST` | `/web/api/contract/v1/...`（静态恢复） | 电子签发起、退房结算与换房写接口 | `tenant/previewContract`, `tenant/create-contract-sign`, `lease/v1/customer/sign[/renew]`, `v3/tenant/checkout[/make-Money]`, `v3/tenants/change/add-cache` | 还原自 `47460`、`25905` 与 `app.77ecc720.js` | 静态 `app.js` 等 |

---

## 4. 财务账单与代付分账域（04）

| Method | Path | 用途 | 关键请求参数 / 载荷 | 核心响应结构与备注 | Evidence ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/web/api/v4/finance/bill` | 日常账目 / 账单主查询（ES） | `?encryptedData=<密文>`（解码：`{pageNum, pageSize, mode, startTime, endTime, quickType, sort, isAccurate}`） | **AES-128-CBC 双向加密**：二期解码还原 **50 字段**（收付汇总金额、逾期/坏账/延期/续租/冻结/流水审单态） | `ev_d3de69...` / `ev_2ff7a7...` |
| `GET` | `/web/api/v4/finance/bill/{billCode}` | 单笔账单全量详情与费用明细 | Path 参数 `billCode` | **6 大区块**：`bill`（73 字段）+ `billItemList[]`（**44 字段**含代金券/定金/免租/滞纳金减免与 `costBearingParty`）+ `pictureList`/`collectionList`/`profitsList`/`meritsList` | `ev_2ff7a7...` |
| `GET` | `/web/api/v4/finance/bill/item` | 账单明细模式分页（对应 `listType=98`） | `?encryptedData=<密文>` | **AES-128-CBC 双向加密**：二期解码还原 **51 字段**（平铺费用行 `billItemCode` 及三级科目） | `ev_2ff7a7...` |
| `GET` | `/web/api/v4/finance/flow` | 实收付资金流水主查询（ES） | `?encryptedData=<密文>` | **AES-128-CBC 双向加密**：**77 字段** + 内嵌核销 `itemList[]`（31 字段），含四级审核（`audit`/`review`/`cashier`/`finalAudit`）、三方服务费、`outTradeNo`、`ledgerStatus` | `ev_2ff7a7...` |
| `GET` | `/web/api/v4/finance/flow/bill/{billCode}` | 指定账单关联资金流水 | Path 参数 `billCode` | 返回该账单已核销流水数组 | `ev_2ff7a7...` |
| `GET` | `/web/api/v4/finance/bill/item/type` | 按场景获取标准化费用字典树 | `?scene=1` | 返回 4 大类费用树（`56` 房东扣款、`57` 租客付费、`102` 付房东其他、`104` 水电气热） | `ev_d9038e...` |
| `GET` | `/web/api/v4/finance/bill/search` | 财务顶部检索框 ES 聚合建议 | `?searchType=...` | 返回按 `sourceType`, `propertyAddr`, `keyword` 分组计数 `docCount`；配套 `es/refresh/config/status` | `ev_d3de69...` |
| `POST` | `/api/finance/qrcode/tips` | 线上扫码收款待确认提示 | `{pageNum, pageSize}` | `{total, status0}` | `ev_d3de69...` |
| `GET` | `/web/api/finance/set/sortSetPage` | 财务风控与作业总规则开关 | — | 46 个开关键（复核、审核、改价禁令、直删权限、合并、尾款、物业/能源费预警等） | `ev_d3de69...` |
| `GET` | `/web/api/v4/finance/flow/item/bill-item-sun-type` | 费用科目三级树 | — | 7 大 `billItemType` (`121`/`104`/`57`/`56`/`122`/`38`/`102`) 下挂完整科目；配套 `v3/dic/find/finance_common_dic/2`（48 项） | `ev_d3de69...` |
| `POST` | `/web/finance/getArrearageTotalMoney` | 欠费统计汇总金额（Iframe） | `{arrearageType, arrearsIdentity, arrearageStatus, roomType, storeIdsStr, ...}` | `{totalCount, arrearageMoney, realPayMoney, restTotalMoney}`；列表接口 `GET /web/finance/getArrearageList` | `ev_d3de69...` |
| `POST` | `/web/income/expend/plan/getPlanList` | 收支计划列表（Iframe） | `{pageNum, pageSize, businessType, statisticsMonth, planType, auditStatus, storeIdsStr}` | 同页并嵌无房源计划 `/web/irrelevant/housing/plan/toIrrHsgPlanListPage` | `ev_d3de69...` |
| `GET` | `/web/entrust/getEntrustTotal` | 代付/出款总额统计与明细（Iframe） | 配合 `GET /web/entrust/getEntrustList` | 41 字段：`orderNo`, `batchNo`, 费率与通道手续费拆解、`qftMoney`/`finalMoney`, `financeId` 关联 | `ev_d3de69...` |
| `GET` | `/web/api/v3/ticket-record/getTicketRecordList` | 发票开票记录列表 | `?pageNum=1&pageSize=18` | 对应开票抬头、税号、金额、开票状态表 | `ev_d3de69...` |
| `POST` | `/web/api/v4/finance/bill/trade/...`（静态恢复） | 单笔/批量收付款核销、冲正与催收 | `bill/trade/{billCode}`, `bill/trade/batch`, `bill/resetToUnTrade`, `bill/collection[/sms[/batch]]`, `qrcode/toQrCodeBill/{payFlowNo}` | 还原自 `app.77ecc720.js` | 静态 `app.js` |

---

## 5. 智能硬件与水电表计域（05）

| Method | Path | 用途 | 关键请求参数 / 载荷 | 核心响应结构与备注 | Evidence ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/web/api/v3/smart/devices` | 硬件设备列表（支持 5 类页签） | `?deviceType={1\|2\|3\|4\|5}&pageNum=1&pageSize=`（`1`门锁/`2`电表/`3`冷水表/`4`热水表/`5`采集器） | 55 字段：实测 `deviceType=1`(11台) 与 `deviceType=2`(653台电表含 `surplusQuantity`/`relayState`/`lowPowerOffProtection*`/`price`) | `ev_390dfb...` / `ev_cf618d...` |
| `GET` | `/web/api/v3/smart/devices/title/count` | 设备在线/通断/低电量卡片 | `?deviceType={1\|2\|3\|4}` | `{total, onLineTotal, offLineTotal, onTotal, offTotal, lowTotal}` | `ev_390dfb...` / `ev_cf618d...` |
| `GET` | `/web/api/smart/device/abnormal` | 异常设备排查列表与跨品类统计 | `?deviceType={1\|2}&pageNum=1&pageSize=`（统计 `/abnormal/statistics`） | **29 字段**：含 `abnormal`, `solve` 排查建议, `abnormalImageUrl`, `manualUrl`（实测锁 1 / 电表 79） | `ev_390dfb...` / `ev_cf618d...` |
| `GET` | `/web/api/smart/lock/password` | 门锁授权密码列表 | `?deviceId=&houseDeviceId=&brandNo=&pageNum=&pageSize=` | **43 字段**：`outPasswordId`, `mode`/`type`/`status`, `autoFrozen`, `canFrozen`, `passwordEditable`, `adminResettable`, 9 项 `view*`；配套 `/smart/lock/config` 与 `/v3/smart/lock/ic` | `ev_cf618d...` |
| `GET` | `/web/api/smart/brand` | 平台全量支持 IoT 硬件生态厂商目录 | `?deviceType={1\|2\|3}` | **32 家官方品牌**（`10001 云丁` 至 `10055 果加` + `10054 蛋贝`）；已绑定账号 `GET /smart/brand/account/bind/1`；筛选分组 `brand-filter-options` | `ev_390dfb...` / `ev_cf618d...` |
| `GET` | `/web/api/smart/electricity/config` | 全局与分房态智能电表计费策略 | `?configType=1` | 63 字段：`payModel` 预/后付费、`accountMode`、峰谷开关、起退租清零、保电时间窗口、最大功率限流、账单逾期/合同到期自动断电 | `ev_390dfb...` |
| `GET` | `/web/api/smart/water/config/company` | 企业级冷/热水表与以电控水策略 | `?configType=3` | 41 字段：`coldWaterPrice`/`hotWaterPrice`、`controlElectric`（**欠水费联动断电**）、`abnormalUsageRemind` | `ev_390dfb...` |
| `GET/POST` | `/api/v3/smart-device/*`（静态 `5778` 还原） | 新版统一设备管理（门锁/电/水/燃气表 `1\|2\|3\|5`） | `{lock\|electricity\|water\|gas}/{list\|detail/{id}\|bind\|unbind/{id}\|{id}/recharge}`, `lock/{id}/password` | **404 根因**：对带 `/web/api` 前缀 Axios 重复拼接 `/api` 导致发往 `/web/api/api/...`；另见 `77515` 网关 `/api/smart/gateway-management/*`（404） | `ev_390dfb...` / `5778` |
| `POST` | `/web/api/smart/{lock\|electricity\|water}/...`（静态恢复） | 硬件控制、IC卡、指纹与充值写接口 | `lock/unlock[V2]`, `lock/password[/blue\|fingerprint]`, `v3/smart/lock/ic/{id}/{freeze\|thaw\|issue}`, `electricity/{operate\|recharge\|usage/hour}` | 还原自 `app.77ecc720.js` | 静态 `app.js` |

---

## 6. 租后工单、微信与审批流域（06）

| Method | Path | 用途 | 关键请求参数 / 载荷 | 核心响应结构与备注 | Evidence ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/web/api/v3/repairManage` | 全渠道维修工单列表（`listType=53`） | `?dateBegin=&dateEnd=&repairType=&roomType=&pageNum=1&pageSize=15` | 46 字段：`companyRepairNum`, `directEnterRepair`, `responsibility`, `creditStatus` 入账状态, `showAiReturnVisitFlag` AI 回访；配合 `stats/source-count`, `stats/cost`, `repairCleanup/audit/settings` | `ev_0e83a1...` |
| `GET` | `/web/api/wechat/maintain/list` | 微信租客自助报修（`listType=49`） | `?pageNum=1&pageSize=15` | 77 字段（强化 `wechat_item`, `wechat_status`, `wechat_comment`, `progressList`, `videoUrl`）；配套 `/wechat/deal/get/2` & `get/carryout` | `ev_0e83a1...` |
| `GET` | `/web/api/wechat/complain/list` | 微信投诉与建议 | `?complainKind=...&pageNum=1&pageSize=18` | 42 字段，追踪受理(`is_handle`)与回访结案(`is_done`, `is_result`) | `ev_0e83a1...` |
| `GET` | `/web/api/wechat/bookroom/list` | 微信预约看房线索 | `?pageNum=1&pageSize=18` | 33 字段：推广页与真实房间映射、预约时段、指派业务员；写入 `POST /wechat/bookroom/add/result`（`5821`） | `ev_0e83a1...` / `5821` |
| `GET` | `/web/api/wechat/turn/checkout/list` | 微信自助退房与转租申请 | `?status=4&pageNum=1&pageSize=18` | 61 字段：同表兼容退房/转租、退款银行信息、`isChange` 交接、3 项 `view*`；写接口 `/addProgress`, `/add/result`, `/agent/checkout`, `/agent/sublease`（`5821`） | `ev_0e83a1...` / `5821` |
| `GET` | `/web/approval/business/toBusinessApprovalInnerPage` | 业务审批 10 大页签容器（Iframe） | 审批节点 `/web/approval/business/{1..10}/approval/set/point` | 完整包含 10 大审批页签及各自 `authCode`（租客/房东租前租后、退房、交割单、代金券、定金登记/退款） | `ev_29eab4...` / `ev_d9038e...` |
| `GET` | `/web/approval/center/{getTenantsAudit\|getHousingAudit\|getCheckoutList\|getDeliveryOrderPageInfo\|getCouponList\|getLandLordCheckoutList\|earnestRefund/list\|earnest/apporve/list}` | 10 大业务审批子页核心查询接口（Iframe） | 按场景传 `businessType`, `storeId`, `groupId`, 审批状态与时间范围 | 配套审批写入接口：`/web/check/beforeAfter/add`, `/web/focus/audit/{judge\|setAllPassed[New]}`, `/web/checkout/tenants/updateApproval`, `/web/approval/center/updateStateByIdAndUser/`, `/web/focus/coupon/{checkCoupon\|saveBatchAudit}`, `/web/approval/center/earnestRefund` | `ev_29eab4...` / `ev_d9038e...` |
| `GET` | `/web/approval/center/getReserveApproveList` | 储备房源审批查询（Iframe 内） | `?approveType=&storeId=&salesmanId=&pageNum=1&pageSize=19` | 内嵌 `/web/approval/center/reserve` | `ev_29eab4...` |
| `GET` | `/web/api/token/getLoginToken` | 工作流外部待办免登凭证 | — | `DirectVendorView`（chunk `73517`）以 `menuUrl + "&token=" + bpmToken` 挂载跨系统待办 iframe | `ev_29eab4...` |

---

## 7. 组织、人事、字典与系统设置域（07）

| Method | Path | 用途 | 关键请求参数 / 载荷 | 核心响应结构与备注 | Evidence ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/web/api/v3/company/position` | 职位权限列表 | `?name=&pageNum=1&pageSize=11` | 17 字段：在职/关闭人数、`dataRange`；配合 `v3/user/assign/count` | `ev_17dd6a...` |
| `GET` | `/web/api/v3/company/position/{id}` | 单个职位完整 RBAC 权限与数据范围 | Path 参数 `id`；配套 `/{id}/user` 与 `/position/permission` | 返回 10 大菜单树 `menuList[]`（每项内含按钮 `authCode` 与 `operType`）及 **16 维精细跨店可见开关 `visibleRangeData`**；写接口 `POST /merge`, `/user/transfer`（`app.js`） | `ev_d9038e...` / `app.js` |
| `GET` | `/web/api/v3/staff/auth/org/dept/tree/-1` | 组织架构部门与员工混合递归树 | Path `-1` 表示根节点 | 以 `elementType` 区分部门节点（`deptInfo`）与员工节点（`staffInfo`）；写接口 `/v3/company/dept*`（`66822`） | `ev_d9038e...` / `66822` |
| `GET` | `/web/store/getStoreList` | 门店列表与资产经营聚合（Iframe） | `?cityId=&pageNum=1&pageSize=17` | 43 字段：预聚合各业态总/未租房数、`reserveHouseCount`、员工在离职数；配合 `POST /web/store/getCityList` | `ev_17dd6a...` |
| `GET` | `/web/api/oa/user/getList` | 员工人事档案、统计与发薪扣款 | `?status=1&pageNum=1&pageSize=18` | 33 字段档案 + `oa/user/statistics` + 近半年 `deduct`/`attendance`/`salaryByHalfAYear`（48 字段三批发薪）；静态 `57898` 含离职交接 `quit/changeUser`、发薪 `addPaySalary` | `ev_17dd6a...` / `57898` |
| `GET` | `/web/dic/find/ztree/data` | 全系统字典目录树 | — | 返回 7 大类、29 个标准业务字典 `code` 树；区域联动 `POST /web/property/getCityOrArea` | `ev_17dd6a...` |
| `GET` | `/web/api/v3/home/page/system/my/account/info` | SaaS 租户有效期、商业配额与消费记录 | — | 60 字段：含 9 类资源包额度余量追踪（房源、短信、电子签、第三方签、图床、人脸、实名、视频、申报/开票主体）与 `consumptionVOS` | `ev_16d6d2...` |
| `GET` | `/web/api/v3/sys/contract/electronics/view` | 电子签约双通道（慧签约 / 上上签） | — | `hqy`、`hqyManyList`（按门店主体映射）、`bestsignSealType`、`cert` CA 开关；标准模板 `GET /v3/sys/contract/standards` | `ev_16d6d2...` |
| `GET` | `/web/api/v3/pay/config/list` | 支付商户、分账与钱包余额（已脱敏） | `?pageNum=1&pageSize=10` | 35 字段：多子商户、可用/冻结/在途余额、信用/分账/扫码授信状态；配合 `/pay/config/set` & `/is/jianxin` | `ev_16d6d2...` |
| `GET` | `/web/api/sms/company/page` | 企业短信模板配置列表 | `?pageNum=1&pageSize=11` | 50 条预置模板（22 字段：`modelName`, `parentModular`, `childModular`, `triggerMode` `1|2|3`） | `ev_16d6d2...` |
| `GET` | `/web/api/lease/v1/tenant/blacklist` | 租客风控黑名单列表 | `?pageNum=1&pageSize=11` | 黑名单检索与批量移除（实测空表） | `ev_16d6d2...` |
| `GET` | `/web/api/recycle/landlord/list` | 房东房源回收站 | `?businessType=2&pageNum=1&pageSize=18` | 退房/删房历史恢复列表（实测空表）；配合 `getPropertyAll`、`common/areaInfo/4` | `ev_16d6d2...` |
| `GET/POST` | `/web/api/v3/patrol/...`（静态 `66822`） | 管家巡房规则与巡房记录 | `patrol/house/{rule\|record}/*`, `patrol/matters/config*` | 还原自 `66822.77a9ade7.chunk.js` | 静态 `66822` |
