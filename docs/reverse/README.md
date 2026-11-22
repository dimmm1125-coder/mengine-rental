# 全房通（quanfangtongvip.com）逆向分析索引（Route A：HAR 离线分析）

本目录用于管理全房通 Web 后台的离线 HAR 取证进度、REA Evidence 记录以及 Clean-Room（净室）领域模型输出。

---

## 一、采证与分析进度

| 序号 | 抓包文件（置于 `captures/`） | 业务域 | 状态 | 目标领域文档 |
| :--- | :--- | :--- | :--- | :--- |
| 00 | `evidence/00-landing-capture.json` / `00-spa-capture.json` | 公开入口、架构摸底与静态分片线索 | 已完成 | [00-public-recon.md](./domains/00-public-recon.md) |
| 01 | `evidence/01-home-bundle.json` / `01-web-bundle.json` | 登录初始化、菜单树、RBAC 权限码、工作台卡片、183 条全量 SPA 路由 | 已完成 | [01-iam-and-menu.md](./domains/01-iam-and-menu.md) |
| 02 | `evidence/02-property-bundle.json` | 房源与房态管理（集中式 / 整租 / 合租三态字典与动作矩阵） | 已完成 | [02-property-domain.md](./domains/02-property-domain.md) |
| 03 | `evidence/03-contract-bundle.json` | 租客与合同管理（统一 `treaty`、企业包租、预约房/客源 CRM） | 已完成 | [03-contract-domain.md](./domains/03-contract-domain.md) |
| 04 | `evidence/04-finance-bundle.json` | 财务账单与代付分账（ES 账单、7 类科目树、风控开关、欠费/计划/代付/开票） | 已完成 | [04-finance-domain.md](./domains/04-finance-domain.md) |
| 05 | `evidence/05-iot-bundle.json` | 智能门锁与水电表（多厂商账号、预付费规则、保电/欠费联动断电） | 已完成 | [05-iot-domain.md](./domains/05-iot-domain.md) |
| 06 | `evidence/06a-workorder-bundle.json` / `06b-approval-bundle.json` | 租后工单、微信服务与审批流（10 大业务审批与待办容器） | 已完成 | [06-workorder-domain.md](./domains/06-workorder-domain.md) |
| 07 | `evidence/07a-org-rbac-bundle.json` / `07b-settings-bundle.json` | 组织人事、RBAC 范围权限、29 项系统字典与商业配置中心 | 已完成 | [07-org-rbac-settings.md](./domains/07-org-rbac-settings.md) |
| 08 | `evidence/08a-details-bundle.json` / `08b-iot-bundle.json` / `08c-approval-rbac-bundle.json` + `08-static/app.77ecc720.js` | 二期深度补采（AES 密文接口还原、合同/账单/流水/门锁密码详情、32 家 IoT 品牌、10 大审批页签与 16 维 RBAC 数据范围） | 已完成 | 已并入 [02](./domains/02-property-domain.md)–[07](./domains/07-org-rbac-settings.md) 与全局汇总文档 |

> 采证操作规范见：[collection-checklist.md](./collection-checklist.md)

---

## 二、汇总产物（Clean-Room 全局交付物）

分模块分析已全部完成并汇总沉淀至以下两份全局架构与契约设计文档：

- [api-catalog.md](./api-catalog.md)：全量核心接口契约清单（Method、Path、用途、请求参数类型、响应结构与 Evidence ID 溯源）
- [domain-er-model.md](./domain-er-model.md)：租房平台统一领域 ER 模型（Mermaid `erDiagram`）、4 大核心状态机（`stateDiagram-v2`）与面向 `mengine-rental` 的现代化演进建议

---

## 三、REA MCP 离线分析约定

1. **摘要先行（Summary-First）**：使用 `inspect_web_network_capture`（`format: "har"`，`detail: "summary"`）离线解码 HAR，获取记录总数、`parent_evidence_id` 与覆盖范围；如有必要通过 `sensitive_values` 传入额外脱敏值。
2. **分页预览筛选**：通过 `inspect_analysis_view`（`view: {kind: "capture", detail: "preview", offset, limit}`）分页浏览请求摘要，过滤静态资源（JS/CSS/图片/字体），锁定业务 API 对应的原始 `record_ordinals`。
3. **按需详查报文**：对筛选出的核心业务接口序号调用 `detail: "complete"` 查看完整请求/响应字段结构与枚举值。
4. **证据可追溯**：每份输出文档均注明引用的 `evidence_id`、实际覆盖的记录序号以及尚未观测到的缺口/待确认项（`unknowns`），不凭空补全未观测字段。
