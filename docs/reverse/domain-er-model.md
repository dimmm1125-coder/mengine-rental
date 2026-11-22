# 全房通（quanfangtongvip.com）统一 Clean-Room 领域 ER 模型与核心状态机

> **目标与适用性**：基于 `00`–`07` 全部实测与静态证据沉淀，剥离遗留技术债（Iframe/加密包装/双字典引擎），为 `mengine-rental` 提供可直接落地的清洁室实体关系模型、状态机契约与现代化演进参考。

---

## 一、全局领域实体关系图（Mermaid `erDiagram`）

```mermaid
erDiagram
    Company ||--o{ StoreFront : operates
    Company ||--|| TenantQuotaLedger : consumes
    Company ||--o{ PositionRole : defines
    PositionRole ||--|| VisibleRangePolicy : scopes_data
    Company ||--o{ SysDictionary : owns
    StoreFront ||--o{ StoreGroup : contains
    StoreFront ||--o{ StaffUser : employs
    PositionRole ||--o{ StaffUser : assigned_to

    StoreFront ||--o{ Housing : manages
    PropertyCommunity ||--o{ Housing : locates
    Housing ||--|{ Room : contains
    Room ||--o{ SmartDevice : binds
    SmartDevice ||--o{ LockPasswordAuth : issues_credential
    Company ||--o{ UtilityRuleConfig : configures
    PropertyCommunity ||--o{ UtilityRuleConfig : overrides

    StoreFront ||--o{ ReserveHousing : tracks
    StoreFront ||--o{ ReserveCustomer : follows
    Room ||--o{ ViewingAppointment : receives

    Housing ||--o{ ContractTreaty : governed_by_landlord
    Room ||--o{ ContractTreaty : leased_by_tenant
    ContractTreaty ||--o{ ContractRentStage : schedules_payout
    Company ||--o{ EnterpriseContract : signs_bulk
    ContractTemplate ||--o{ ContractTreaty : instantiates
    CaSignatureChannel ||--o{ ContractTreaty : signs_digitally

    ContractTreaty ||--o{ FinanceBill : generates
    RepairWorkOrder ||--o{ FinanceBill : settles
    FinanceBill ||--|{ FinanceBillItem : itemizes
    FinanceBill ||--o{ FinanceFlowRecord : paid_via
    FeeSubjectDict ||--o{ FinanceBillItem : classifies
    PaymentMerchantWallet ||--o{ FinanceBill : collects
    FinanceFlowRecord ||--o{ EntrustPayoutOrder : triggers_payout
    FinanceBill ||--o{ InvoiceRecord : invoices

    Room ||--o{ RepairWorkOrder : services
    Room ||--o{ WeChatComplain : receives_feedback
    ContractTreaty ||--o{ CheckoutSubleaseRequest : terminates_or_transfers
    Company ||--o{ ApprovalInstance : governs
    Company ||--o{ TenantBlacklist : blocks

    Company {
        bigint company_id PK
        string company_name
        date use_start_time
        date use_end_time
        json feature_flags
    }
    TenantQuotaLedger {
        bigint id PK
        bigint company_id FK
        int surplus_room
        int surplus_contract
        int surplus_sms
        int surplus_face_recognition
        int surplus_cert
    }
    StoreFront {
        bigint store_id PK
        bigint city_id
        string store_name
        bigint store_manager_id
        int grouping_status
    }
    PositionRole {
        bigint position_id PK
        string role_name
        string data_range
        int view_housing_data_mode
        json menu_permissions
    }
    VisibleRangePolicy {
        bigint position_id FK
        int view_refine_data_mode
        boolean can_see_other_deposit
        boolean can_see_other_checkout
        boolean can_see_other_sublease
        boolean other_store_not_rented
        boolean other_store_already_rented
        json allowed_store_groups
    }
    StaffUser {
        bigint user_id PK
        string user_number
        bigint store_id FK
        bigint position_id FK
        string regular_status
        int working_years
    }
    PropertyCommunity {
        bigint property_id PK
        bigint area_id
        string property_addr
    }
    Housing {
        bigint housing_id PK
        bigint store_id FK
        bigint property_id FK
        int business_type
        string door_number
        string huxing
        decimal floor_price
    }
    Room {
        bigint room_id PK
        bigint housing_id FK
        string house_code
        string room_number
        int business_type
        string lease_state
        boolean is_dirty
        boolean is_config
        boolean is_freeze
        decimal pricing_money
    }
    SmartDevice {
        bigint device_id PK
        bigint room_id FK
        bigint public_area_id
        string device_type
        string brand_no
        string device_no
        int online_state
        int relay_state
        int pay_model
        decimal surplus_quantity
        boolean auto_authorize_flag
    }
    LockPasswordAuth {
        bigint auth_id PK
        bigint device_id FK
        string out_password_id
        int auth_mode
        int password_type
        int status
        boolean auto_frozen
        datetime start_time
        datetime end_time
    }
    UtilityRuleConfig {
        bigint rule_id PK
        bigint company_id FK
        bigint property_id FK
        string utility_type
        int pay_model
        string account_mode
        decimal base_price
        boolean lease_start_clear
        boolean bill_overdue_power_off
        boolean control_electric
    }
    ReserveHousing {
        bigint reserve_id PK
        bigint store_id FK
        bigint salesman_id
        string audit_status
        string plate_type
    }
    ReserveCustomer {
        bigint client_id PK
        bigint store_id FK
        bigint salesman_id
        string client_state
        int public_or_private
        decimal min_money
        decimal max_money
    }
    ViewingAppointment {
        bigint book_id PK
        bigint room_id FK
        bigint agent_id
        datetime looking_time
        string time_slot
        string result
    }
    ContractTreaty {
        bigint contract_id PK
        bigint housing_id FK
        bigint room_id FK
        int rent_type
        int business_type
        int contract_type
        int contract_nature
        int issign
        int contract_status
        string before_audit_status
        string after_audit_status
        date contract_start
        date contract_end
        decimal rent_price
        decimal deposit_money
        boolean is_freeze
        boolean is_renewed
    }
    ContractRentStage {
        bigint stage_id PK
        bigint contract_id FK
        int pay_count
        date start_time
        date end_time
        int free_rent_day
        decimal housing_money
    }
    EnterpriseContract {
        bigint enterprise_contract_id PK
        bigint company_id FK
        int bundle_count
        string customer_state
        decimal rent_price
    }
    ContractTemplate {
        bigint template_id PK
        int business_type
        int contract_type
        int subject_num
        int trust_type
    }
    CaSignatureChannel {
        bigint channel_id PK
        string provider_code
        bigint contract_subject_id
        string seal_type
        string enterprise_status
    }
    FinanceBill {
        bigint bill_id PK
        bigint contract_id FK
        bigint store_id FK
        int source_type
        int trade_direction
        date trade_date
        decimal receivable_amount
        decimal real_amount
        decimal late_money
        string bill_status
    }
    FinanceBillItem {
        bigint item_id PK
        bigint bill_id FK
        bigint fee_subject_id FK
        string bill_period
        decimal amount
        decimal coupon_money
        decimal earnest_money
        decimal discount_money
        decimal rent_free_money
        int cost_bearing_party
    }
    FinanceFlowRecord {
        bigint flow_id PK
        string serial_number
        string out_trade_no
        int nature
        int method
        decimal trade_money
        decimal late_money
        decimal company_service
        decimal tenant_service
        decimal payee_service
        int audit
        int review
        int cashier
        int final_audit
        int ledger_status
    }
    FeeSubjectDict {
        bigint subject_id PK
        int bill_item_type
        string subject_code
        string subject_name
    }
    PaymentMerchantWallet {
        bigint wallet_id PK
        bigint contract_subject_id
        string merchant_son
        boolean is_ledger
        decimal able_balance
        decimal freeze_balance
        decimal settling_balance
    }
    EntrustPayoutOrder {
        bigint entrust_id PK
        bigint finance_id FK
        string order_no
        string batch_no
        int public_tag
        decimal should_amount
        decimal platform_fee
        decimal channel_fee
        decimal final_money
        int order_status
    }
    InvoiceRecord {
        bigint ticket_id PK
        bigint company_id FK
        decimal invoice_amount
        string invoice_status
    }
    RepairWorkOrder {
        bigint repair_id PK
        bigint room_id FK
        int repair_source
        int responsibility
        boolean direct_enter_repair
        int repair_status
        int intersection
        int credit_status
        decimal collect_cost
        decimal parts_cost
    }
    WeChatComplain {
        bigint complain_id PK
        bigint room_id FK
        int complain_kind
        int is_handle
        int is_done
    }
    CheckoutSubleaseRequest {
        bigint req_id PK
        bigint contract_id FK
        string check_type
        date expect_time
        string refund_account
        int status
    }
    ApprovalInstance {
        bigint approval_id PK
        string biz_scene
        bigint biz_entity_id
        string auth_code
        int audit_status
    }
    TenantBlacklist {
        bigint blacklist_id PK
        bigint company_id FK
        string id_type
        string reason
    }
```

---

## 二、核心领域生命周期状态机（Mermaid `stateDiagram-v2`）

### 2.1 房间出租态与运营控制态（`Room`）

```mermaid
stateDiagram-v2
    [*] --> Vacant: 录房并审核通过
    Vacant --> Reserved: 登记定金(register_deposit)
    Reserved --> Vacant: 退定/违约作废
    Vacant --> Leased: 签约租客(register_tenant / e_contract)
    Reserved --> Leased: 定金转签约
    Leased --> PendingCheckout: 申请退房/转租(TreatCheckOut / TreatSublease)
    Leased --> ExpiringOrExpired: 租赁期满(已到期)
    PendingCheckout --> Vacant: 退房平账+门锁失活+电表清零
    ExpiringOrExpired --> Leased: 续约/延期(renew / extend)
    ExpiringOrExpired --> Vacant: 到期退房结算

    state OperationalFlags {
        [*] --> CleanReady
        CleanReady --> Dirty: 设为脏房(dirty_room)
        CleanReady --> Configuring: 设为配置中(config_room)
        CleanReady --> Frozen: 冻结房源(freeze_room)
    }
```

### 2.2 统一合同与签前/签后双审核状态机（`ContractTreaty`）

```mermaid
stateDiagram-v2
    [*] --> DraftCreated: 登记生成(contractCreateTime)
    DraftCreated --> BeforeAuditPending: 开启签前审(tenantsBefore / housingBefore)
    BeforeAuditPending --> DraftCreated: 审单驳回修改
    BeforeAuditPending --> ToBeSigned: 审单通过 / 免审直通
    DraftCreated --> ToBeSigned: 未开启签前审

    ToBeSigned --> SignedActive: 电子签(慧签约/上上签)或纸质上传(uploadPaperFile)
    SignedActive --> AfterAuditPending: 开启签后审(tenantsAfter / housingAfter)
    AfterAuditPending --> FrozenOrRectify: 签后复核不通过(isFreeze)
    FrozenOrRectify --> ActiveExecuting: 修正通过
    SignedActive --> ActiveExecuting: 未开启签后审

    ActiveExecuting --> SignedActive: 续租生成新约(isRenewed)
    ActiveExecuting --> SettledClosed: 正常到期 / 提前退租 / 转租交割(checkoutTime)
```

### 2.3 财务账单与代付出款清算流（`FinanceBill` & `EntrustPayout`）

```mermaid
stateDiagram-v2
    [*] --> PendingBill: 合同周期拆分 / 工单入账(creditStatus) / 手工记账
    PendingBill --> OverdueBill: 超过应收付日未结清 -> 计算违约金 & 触发IoT欠费断电检查
    PendingBill --> PartialSettled: 部份收付款(all_real_money < all_trade_money)
    OverdueBill --> PartialSettled: 补缴部分款项
    PendingBill --> SettledPaid: 线上支付分账 / 扫码确认 / 线下平账
    OverdueBill --> SettledPaid: 全额清偿(可恢复通电)
    PartialSettled --> SettledPaid: 结清尾款(finalSet)

    SettledPaid --> EntrustQueued: 应付房东租金/退租退款进入批量代付(batchNo)
    EntrustQueued --> PayoutProcessing: 扣减平台费(qftServiceMoney)+通道费(serviceMoney)划拨
    PayoutProcessing --> PayoutSuccess: 通道回执成功(actualPayTime)
    PayoutProcessing --> PayoutFailed: 银行退票(retMsg) -> 待核销重提
```

### 2.4 租后维修工单全闭环状态机（`RepairWorkOrder`）

```mermaid
stateDiagram-v2
    [*] --> Submitted: PC/APP登记或微信报修(wechat_item)
    Submitted --> PreAuditPending: 开启报修前置审核(preAuditStatus / wechat_status)
    PreAuditPending --> Dispatched: 审核通过并指派师傅(dispatchUserId -> repairId)
    Submitted --> Dispatched: 免前置审核直接派单
    Dispatched --> InProgress: 师傅领取(receive) & 校验directEnterRepair
    InProgress --> CompletedWaitConfirm: 施工完毕填写收客费/配件费 & 责任归属(responsibility)
    CompletedWaitConfirm --> AccountPosted: 完成确认(confirmStatus) + 是否交差(intersection) -> 账单入账(creditStatus)
    AccountPosted --> ClosedArchived: 人工/AI回访(showAiReturnVisitFlag) & 租客点评(wechat_comment)
```

---

## 三、面向 `mengine-rental` 的 Clean-Room 现代化架构建议

1. **统一“业务形态 × 合同方向”双正交枚举，消灭烟囱式分表**
   - 借鉴全房通 `businessType` (`1` 集中 / `2` 整租 / `3` 合租) 与 `rentType` (`1` 收款租客 / `2` 付款业主) 的统一引擎设计，在新系统中用同一组领域模型承载长租、分散与包租资产，避免为不同业态复制 3 套独立 CRUD。
2. **用配置继承链代替散落全局开关**
   - 参考 `sets/default/{businessType}?housingId=` 及 `electricity/config` 的 `payModelSourceType` 设计，显式构建 **Tenant(公司) -> Project/Store(门店/楼盘) -> Room(房间)** 三级规则继承与覆写机制（涵括押金规则、水电单价、公摊比例与催缴提前天数）。
3. **分离 OLTP 账本与 ES/读模型宽表，废弃前端硬加密列表伪装**
   - 全房通通过 `v4/finance/bill` 同步 ES 实现百万级账单多条件筛选，同时以 `encryptedData` 保护列表接口；Clean-Room 实现应直接以强 RBAC + 后端行级字段裁剪（类似 `viewTenantsPhone` 控制能力）保障安全，读写分离通过领域事件异步投递 ES/OLAP 读库。
4. **消除新旧混合技术债：全 API 化替代 Thymeleaf Iframe 与 `customlist`**
   - 全房通现网在“储备客源、欠费统计、收支计划、代付管理、审批中心、门店与字典设置、待办容器 `DirectVendorView`”仍有大量遗留 `/web/*` Iframe 嵌套与老旧 `customlist` 接口；`mengine-rental` 应统一收口为单一前后端分离 JSON/REST 或 GraphQL 契约、统一视图偏好设置与通用状态机审批工作流引擎（`ApprovalInstance`）。
5. **契约与资金流强制不可变审计闭环**
   - 合同明细冗余锁定签约时点地址与价格条款；代付流水显式持久化“应付总额 -> 平台信息费 -> 支付通道费 -> 到账净额”四段金额并强绑定账单流水 ID（`financeId`）；任何修改/删除财务账单写入高优先级不可忽略待办审计日志。
6. **物联网网关抽象与事件驱动风控联动**
   - 通过统一 `IoTDeviceAdapter` 对接多门锁/水电厂商多子账号，核心商业链路以领域事件联动：**签约生效/续约 -> 自动下发/延期门锁密码**；**水电欠费或账单逾期 -> 检查保电时间窗口 (`LowPowerOffProtection`) 后执行智能跳闸（含“欠水费联动断电 `controlElectric`”）**；**退房平账 -> 门锁失活 + 表计清零**。
