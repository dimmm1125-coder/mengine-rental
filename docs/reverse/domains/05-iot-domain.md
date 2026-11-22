# 05 智能硬件与水电表域（Smart Hardware / IoT）Clean-Room 领域分析

## 1. 取证元数据与覆盖范围

- **取证 Evidence ID**：
  - 一期硬件页面抓包：`ev_390dfbd4c5f84cb28526621b75c9f1b87c10fe0f04b61247d5364ca1f6f5f516`（`evidence/05-iot-bundle.json`，`events.retained=179`, `dropped=2` 仅涉及 Webpack JS 分片 `25604.*.chunk.js` 与 `50522.*.chunk.js`）
  - 二期多设备类型、门锁密码与全品牌目录补采：`ev_cf618dcb3d8a551e644675da2845c2788f3e33fd1172aa2eb140a7837a8203c3`（`evidence/08b-iot-bundle.json`，`events.retained=246`, `dropped=2`）+ 静态分片 `5778.123ba868.chunk.js`、`77515.96142497.chunk.js` 与 `08-static/app.77ecc720.js`
- **采样方式**：基于已认证 Chrome 会话（`?_p=2`）只读访问以下 3 个 IoT 相关路由，未执行门锁开锁、下发密码、拉闸/合闸或硬件绑定写操作：
  1. `#/smart-hardware/hardware-management`（实测自动重定向至 `#/renting/hardware-management`）
  2. `#/renting/smart-device-management`（统一设备管理：当前环境界面加载但接口双拼前缀报错）
  3. `#/renting/hardware-management`（现网生产主用智能硬件管理台）

---

## 2. 路由现状与多版本迁移特征

| 路由地址 | 页面状态 | 接口健康度 | 说明 |
| :--- | :--- | :--- | :--- |
| `#/renting/hardware-management` | **现网主用** | 200 正常 | 承载智能门锁（默认展示）、异常设备统计、品牌账号绑定与水电全局规则读取 |
| `#/smart-hardware/hardware-management` | **路由重定向** | 自动跳转 | 跳转回 `#/renting/hardware-management` |
| `#/renting/smart-device-management` | **v3 在建/未通** | **404 报错** | 调用 `/web/api/api/v3/smart-device/lock/list` 与 `/web/api/api/v3/smart-device/brand/config/by-type`（路径出现双拼 `/api/api/`），表明新版“统一设备管理”尚未完成线上网关适配 |

---

## 3. 核心接口契约与设备数据模型（脱敏）

### 3.1 设备清单与多品牌厂商集成

1. **厂商账号绑定矩阵**：`GET /web/api/smart/brand/account/bind/1`
   - **数据结构**：`accountId`, `accountNo`, `account`, `brandNo`, `brandName`, `accountAlias`, `authStatus`, `mode`, `systemUrl`, `icon`, `details`。
   - **实测已绑定厂商（账号凭证字段已脱敏剔除）**：
     - **科技侠**（`brandNo: "10004"`, 筛选 ID `6`，支持同品牌多账号绑定）
     - **智房门锁**（`brandNo: "10006"`, 筛选 ID `14`）
   - 结合 `00-public-recon.md` 静态分片线索（chunk `92386`），平台在代码层亦预置了对**云丁（Yunding）智能表计**的适配。
2. **品牌筛选项与有设备房源**：
   - `GET /web/api/v3/smart/devices/brand-filter-options?deviceType=...` -> `[{id, name}]`
   - `GET /web/api/v3/smart/devices/property?deviceType=...` -> 已挂载设备的集中式/分散式楼盘下拉列表 `[{id, name}]`
3. **跨品类异常统计（三大品类枚举）**：`GET /web/api/smart/device/abnormal/statistics?deviceType=...&pageNum=1&pageSize=99999`
   - **返回**：`{total, lock, electricity, water}` — 显式定义三大硬件品类：**智能门锁（`lock`）**、**智能电表（`electricity`）**、**智能水表（`water`）**。
4. **设备状态汇总卡片**：`GET /web/api/v3/smart/devices/title/count?deviceType=...`
   - **返回**：`{total, onLineTotal, offLineTotal, onTotal, offTotal, lowTotal}`（设备总数、在线/离线、合闸/断电或通断状态、低电量报警数）。
5. **统一设备主列表（`listType=102`）**：`GET /web/api/v3/smart/devices?deviceType=...&pageNum=1&pageSize=14`
   - **55 个核心字段（按域归纳）**：
     - **设备标识**：`deviceId`, `houseDeviceId`, `statisticId`, `brandNo`, `smartBrand`, `smartBrandName`, `deviceType`, `ammeterSn`, `deviceNo`, `deviceName`, `lockType`, `electricityType`, `waterType`。
     - **房源与公区挂接**：`businessType`, `housingId`, `roomId`, `publicAreaId`, `publicAreaName`（支持楼道/公区表计）, `propertyAdrrId`, `propertyAdrrName`, `storeId`, `storeName`, `groupId`, `building`, `unitName`, `doorNumber`, `roomNumber`, `relatedFloorStr`, `focusJointMode`。
     - **运行与控制状态**：`onlineState`（在线态）, `electicQuantity`（门锁电量）, `lowBattery`（低电量标记）, `relayState`（继电器通断状态）, `manualControlStatus`（人工强控状态）, `surplusQuantity`（预付费剩余度/吨数）, `unPaidQuantity`（待结算欠费量）。
     - **授权与计费策略**：`payModel`, `payModeVaild`, `focusJointPayMode`, `supportPaidModel`, `price`, `devicePricingTiered`（阶梯电价/水价配置）, `autoAuthorizeFlag`（签约自动下发开门权限开关）, `lowPowerOffProtectionEnabled` / `StartHour` / `EndHour`（防夜间误断电保护窗口）。
     - **责任人**：`butlerUserId`, `butlerUserName`, `butlerUserPhone`, `tenantId`, `isLease`, `createTime`。
   - **视图与列配置（`listType=102`）**：
     - 默认筛选器（`list-view`）：`businessType`, `propertyAdrrId`, `smartBrand`, `butlerUserId`。
     - 默认显示列（`list-config`）：`onlineState`(联网状态), `propertyAdrrName`(绑定房源), `businessType`(业务类型), `smartBrandName`(设备品牌), `deviceNo`(门锁编号), `electicQuantity`(电量), `butlerUserName`(管家)。
     - UI 顶栏操作：`绑定门锁`、`批量绑定`、`设备异常`、`设备授权`、`硬件配置`。

---

## 4. 水电表智能计费与联动控制策略引擎

页面初始化同步拉取租客/企业级**电表规则**与**水表规则**两套极其完备的策略表（含 63 + 41 个配置字段）：

### 4.1 智能电表规则（`GET /web/api/smart/electricity/config?configType=...`）

- **计费模式**：`payModel` / `payModelName`（实测样本：`payModel=1` `预付费`, `accountMode="DEVICE"` 按设备独立建账，并支持 `payModelConfigs` 组合）、`focusJointPayMode`（合租分摊计费模式：`wholePeak` / `jointPeak` / `focusPeak` / `peakBrand` 峰谷分时电价开关）。
- **电价与公摊**：`price`（总单价，示例 `0.78`）、`basicPrice`（基础电价）、`surchargePrice`（附加/服务费）、`defaultPriceConfig`、`isPublic` / `publicModel` / `publicShare`（公摊电表分摊算法）、`calibrateQuantity`（更换或初始底数校准）。
- **租期与清零策略**：`leaseStartClear`（入住起租清零）、`leaseEndClear`（退租清零）、`vacantUseTime`（空置期免费/允许用电管控）、`contractExpirePowerOff`（**合同到期自动断电**）、`peakCheckOutNoOut`。
- **欠费与安全保护阈值**：`overdraftElectricity`（允许透支电量）、`rechargeMinAmount`（单次最低充值金额）、`cutThreshold`（预付费断电阈值）、`lowElectricityThreshold`（低电量告警阈值）、`maxPower`（**恶性负载/最大功率限流**）、`lowPowerOffProtectionEnabled` + `lowPowerOffProtectionStartHour` / `EndHour`（**保电时段**：夜间或特定时段即使欠费也不立即跳闸）、`billOverduePowerOff` + `billOverdueDays` + `focusJointChildBillOverduePowerOff`（**账单逾期自动拉闸断电**，支持整租房源及合租子房间账单联动！）。
- **周期自动出账**：`billDayType`、`billGenerateAhead`、`billGenerateDay`、`billPayDelay`（按抄表日提前生成水电费账单并推入财务域）。

### 4.2 智能水表规则（`GET /web/api/smart/water/config/company?configType=...`）

- **冷热水分离定价**：`coldWaterPrice`（冷水单价）、`hotWaterPrice`（热水单价）。
- **跨设备核心风控联动**：`controlElectric` — **欠水费联动断电开关**（长租场景下多数机械改远传水表不具备独立远程关阀能力，系统通过电表继电器实现“欠水费触发断电”强制催缴）。
- **异常与断水保护**：`cutThreshold` / `cutWaterThreshold`（断水阈值）、`lowThreshold`（余量预警）、`overdueDays`、`abnormalUsageRemind`（异常高用水告警，用于排查爆管/长流水/马桶漏水）、`billDayType` / `billGenerateAhead` / `billGenerateDay` / `billPayDelay`。

---

## 5. 二期深采：多设备分类、门锁密码、32 家全品牌目录与 v3 新版统一设备 API（08b 补采）

### 5.1 设备分类页签与电表/水表/异常列表实测数据

`#/renting/hardware-management` 顶部实际存在 5 个硬件页签：`门锁 (deviceType=1)`、`电表 (2)`、`冷水表 (3)`、`热水表 (4)`、`采集器 (5)`：
- **电表（`deviceType=2`）**：实测 **653 台在用智能电表**（`onLineTotal: 574`, `offLineTotal: 79`, `onTotal: 629`, `offTotal: 24`, `lowTotal: 11`），品牌筛选分组 `[{"brandGroup": "ZHIFANG", "name": "智房", "smartBrands": [8, 22, 37]}]`。与门锁共用的 55 字段列表中，电表额外激活 `payModel`, `payModeVaild`, `supportPaidModel`, `surplusQuantity`（剩余电量度）, `lowPowerOffProtectionEnabled/StartHour/EndHour`, `unPaidQuantity`, `lowBattery`, `relayState`（继电器分合闸状态）, `manualControlStatus`, `price`。
- **冷水表（`3`）/ 热水表（`4`）/ 采集器（`5`）**：当前演示账号绑定数为 `0`；静态分片 `77515` 另定义采集器/网关路由 `/api/smart/gateway-management/*`（现网请求返回 404）。
- **异常设备排查列表（`GET /web/api/smart/device/abnormal?deviceType={1|2}`）**：实测 `1` 台异常门锁、`79` 台异常电表；返回 **29 字段**：包含 `abnormalType` / `abnormal`（异常原因）、`solve`（建议处理方案）、`reasonCode`、`abnormalImageUrl` / `manualUrl`（图文排查指引）。

### 5.2 门锁密码体系与全平台 32 家 IoT 厂商目录

- **门锁密码清单（`GET /web/api/smart/lock/password`）**：实测 **43 个字段**：包含 `outPasswordId`, `password`, `startTime`, `endTime`, `name`, `mode`/`modeName`（下发方式：平台密码/蓝牙/离线等）, `type`/`typeName`（租客/管家/临时密码）, `status`/`statusName`, `autoFrozen`（逾期/到期自动冻结标记）, `keyId`, `canFrozen`, `passwordEditable`, `adminResettable`, 另带 9 项租客隐私权限开关 `view*`。
- **平台全量支持 32 家硬件品牌目录（`GET /web/api/smart/brand?deviceType={1|2|3}`）**：返回 `{id, brandNo, brandName, officialWebsite, icon, supportedDeviceTypes}`：
  - `10001` 云丁、`10002` 超仪、`10003`/`10015`/`10030` 智房、`10004` 科技侠、`10005` 蜂电、`10006` 智房门锁、`10007` 领虎、`10012` 创佳门锁、`10013` 辰域、`10016` 慧享佳、`10017` 宜管家、`10018` 集社、`10019` 乐开、`10020` 凯迪仕、`10024` 科德、`10025` 全民认证、`10028` 久婵物联、`10039` 小之物联、`10042` 合众致达、`10043` 汉光、`10044` 雷优、`10045` 威流、`10046` 若禅、`10047` 安科瑞、`10048` 亿玛、`10049` 杨格、`10052` 城山、`10053` 华立、`10054` 蛋贝、`10055` 果加。

### 5.3 v3 统一设备管理分片（`5778.123ba868.chunk.js`）404 根因与完整契约

1. **404 根因定位**：`5778` 分片使用已配置 `baseURL: "/web/api"` 的 Axios 实例 `r.Z`，却以 `/api/v3/smart-device/...`（多写了 `/api`）发起请求，导致线上实际请求 `/web/api/api/v3/smart-device/...` 触发 HTTP 404。
2. **代码内完整设备类型与接口族**：支持 `1=门锁`、`2=电表`、`3=水表`、`5=燃气表`（注意新模块用 `5` 表示燃气表、支持日用气上限 `dailyUsageLimit`，品牌 `10030` 区分“采集器” vs “网关”）：
   - 列表与品牌：`GET /v3/smart-device/{lock|electricity|water|gas}/list`、`GET /v3/smart-device/brand/config/by-type`、`/{brandNo}`
   - 详情与解绑定：`GET /v3/smart-device/{lock|electricity|water|gas}/detail/{id}`、`POST .../bind`、`POST .../unbind/{id}`
   - 控制与充值：`POST /v3/smart-device/lock/{id}/password`（下发密码）、`POST /v3/smart-device/{electricity|water|gas}/{id}/recharge`（按量充值）
3. **现网 `app.77ecc720.js` 硬件写操作端点补充**：远程开锁 `POST /web/api/smart/lock/unlock[V2]`、指纹/IC 卡 `/web/api/smart/lock/password/fingerprint*` 与 `/web/api/v3/smart/lock/ic[/{id}/{freeze|thaw|issue}]`、电表拉合闸/充值 `/web/api/smart/electricity/{operate|recharge|usage/hour}`、水表操作 `/web/api/smart/water/{operate/record/list|recharge/list}`。

---

## 6. Clean-Room 领域建模建议与已知缺口（Unknowns）

### 6.1 架构启发（面向 `mengine-rental`）

1. **硬件平台抽象适配器 + 多厂商多账号租户隔离**：同一企业可能签约多个门锁/水电厂商甚至同一品牌下多个子账号（如按门店签约不同批科技侠账号），厂商凭据表需独立于 `Tenant` 设计 `VendorAccount`，支持按门店/楼盘映射。
2. **规则继承优先级（Company -> PropertyAddr -> House/Room）**：观察电表/水表响应中的 `payModelSourceType`、`payModelRuleOverridden` 与 `roomList` 字段可知，策略引擎支持公司默认 -> 楼盘覆盖 -> 单间覆写三层继承；建议 `mengine-rental` 采用显式覆盖层级模型避免配置漂移。
3. **合约与账务事件驱动硬件控制**：将“合同签约生效 -> 下发临时/租期门锁密码 (`autoAuthorizeFlag`)”、“账单逾期 -> 触发保电窗口检查后拉闸 (`billOverduePowerOff`)”、“合同退租 -> 门锁失效+电表清零 (`leaseEndClear`)”建模为领域事件订阅机制，硬件网关异步执行并记录控制流水。

### 6.2 当前未观测项（Unknowns）

- **单台门锁透传详情（`smart/device/detail`）与 IC 卡列表（`v3/smart/lock/ic`）实测行字段**：本次对示例离线/待响应设备请求 `smart/device/detail` 返回业务提示 `code: "4005"`（网络繁忙），`v3/smart/lock/ic` 需必填卡类型参数（`卡类型不能为空`）；水表（`3`/`4`）与采集器（`5`）因当前企业绑定数为 `0` 返回空数组 `[]`。
- **厂商原始接入凭据与私钥**：`brand/account/bind/1` 返回的 `account`/`accountNo`/`details` 为实测真实租户三方账号信息，按净室脱敏要求已严格剔除。
