# 00 - 全房通公开入口与前端静态基线侦察（Public Recon）

> **性质说明**：本文档全部基于公开可达页面与前端公开脚本的被动/只读抓取及静态解析沉淀，未绕过任何登录鉴权或人机验证，未包含真实账号凭据或业务数据。

---

## 一、证据来源与覆盖度

| 采集项 | REA Evidence ID | 本地证据文件 | 覆盖说明与局限性 |
| :--- | :--- | :--- | :--- |
| 公开入口首页 `https://www.quanfangtongvip.com/` | `ev_a2c25e852efebedc25aae6e3d673715f6c6846b5ea7f2797d9729d279c3b4c1f` | `evidence/00-landing-capture.json` | 完整记录 99 笔网络事务、无障碍树；部分 `>64 KiB` 预加载脚本在本次默认上限下未保留响应体 |
| 首页公开脚本静态解析 | `ev_52345918a660293b9f206d5bef73c9f208a9c34490cacf782c6826e473134d23` | `evidence/00-scripts-landing/` | 完成已导出脚本 AST 解析；`notPower.js` 因体积超默认限制未纳入 |
| SPA 入口 `https://www.quanfangtongvip.com/spa/` | `ev_ffbe0713eea9f9a87bbc3ebdb1f764ddb4a33d7b750c1cf50c52d7a3632092e2` | `evidence/00-spa-capture.json` | 放宽单响应上限至 2 MiB，记录 SPA 跳转 `/spa/#/home` 后因未登录被服务端 `302` 至 `/login` 并回到登录页的完整过程 |
| SPA 核心业务分片静态解析（7 个文件，457,498 B） | `ev_d14b5e11641d1284a90b17296f13a243cdd3ead8e3ff0e6605fa310045412b07` | `evidence/00-spa-app-only/` | 7/7 文件全部解析完成（`0` 解析失败）；`app.77ecc720.js` 及超 2 MiB 的 `vendors.*` 未保留响应体，全量前端路由与全部 API 仍属未知 |

---

## 二、入口形态、技术栈与客户端分发

### 1. 混合前端架构（MPA 登录壳 + 内嵌 Vue 2 Webpack SPA）
全房通并非单一纯前后端分离站点，而是采用**新旧并存的混合架构**：
1. **外层门户 / 登录壳（`www.quanfangtongvip.com` + `newqft.quanfangtongvip.com/qft-web/prod/static/...`）**
   - 服务端渲染 HTML（`title: 全房通公寓管理系统  400-640-1818`），配合 `jQuery 1.11.1`、`Layui`、`Bootstrap-select`、`DataTables`、`SuperSlide`、`Socket.IO 2.0.3`（消息通知 `sys.notice-1.0.js`）与 `jsencrypt.min.js`（登录 RSA 加密）。
   - 登录页通过 `prefetching.js` 注入隐藏 `<iframe src="/spa/prefetching.html">` 预加载新版 SPA 静态资源。
2. **新版主业务前端 SPA（`www.quanfangtongvip.com/spa/` + `qftstatic.quanfangtongvip.com/qft-app/prod/...`）**
   - 基于 **Vue 2 + Element UI**（`element-ui.*.js`），使用 **Webpack 5**（`webpackChunk_qft_app_web`）分包构建。
   - `runtime.49a8977f.js` 中包含庞大的分片映射表（JS 与 CSS 映射共 3,275 个条目），并显式命名了核心房态模块分片：
     - 合租/分散式：`shared`、`shared-classic-landlord`、`shared-classic-room`
     - 整租：`exclusive`、`exclusive-classic-landlord`、`exclusive-classic-room`
     - 集中式：`centralized`
     - 房态图时间/属性视图：`room-homeogram-time`、`room-homeogram-property`
3. **前端监控与人机验证域名**
   - 前端性能与埋点监控：`https://webfunny.quanfangtongvip.com`（`/wfMonitor/initCf`、`/wfMonitor/upLogs`、`/wfEvent/initCf`、`/wfEvent/upEvents`）
   - 验证码：腾讯云防水墙 `https://turing.captcha.qcloud.com/TCaptcha.js` 与 `turing.captcha.gtimg.com`（`appId: 2008844284`）

### 2. 官方桌面客户端下载链路（从登录页内联 JS 观测）
登录页根据客户端 `navigator.userAgent` 动态切换客户端下载链接（版权方：**重庆航畅科技有限公司**）：
- **Windows 64 位**：`https://newqft.quanfangtongvip.com/win/64/%E5%85%A8%E6%88%BF%E9%80%9A%E6%97%97%E8%88%B0%E7%89%88%20Setup%204.1.4.exe`（全房通旗舰版 Setup 4.1.4.exe）
- **Windows 32 位**：`https://newqft.quanfangtongvip.com/win/32/%E5%85%A8%E6%88%BF%E9%80%9A%E6%97%97%E8%88%B0%E7%89%88%20Setup%204.1.4.exe`
- **macOS**：`https://image.quanfangtong.net/win/mac/%E5%85%A8%E6%88%BF%E9%80%9A%E6%97%97%E8%88%B0%E7%89%88-4.1.1-20250205-mac.zip`

---

## 三、公开阶段已观测到的接口与业务线索

### 1. 认证与多公司登录流（来自首页内联脚本）
- **多方式登录**：支持 `密码登录`、`验证码登录`、`扫码登录`（`login_type` 切换）。
- **RSA 加密传输**：密码与短信验证码提交前通过前端内置 RSA 公钥（`JSEncrypt`）加密后提交。
- **多企业主体选择**：单个账号可能隶属多个公司（`data.companyList.effectiveList`，按 `companyId` 选择进入，对应 `/web/index`）。
- **观测到的认证相关端点**：
  - `POST /web/check-login`（账号密码登录）
  - `POST /web/check-login/sms`（短信验证码登录）
  - `/web/sms/send/{account}/QFT1000004/{ticket}/{randstr}`（结合腾讯验证码下发短信）
  - `/web/loginPic/cleanErrorCount`
  - `/web/qr/code/get/login`、`/web/qr/code/get/login/info`、`/web/qr/code/login/confirm`（扫码登录轮询与确认）
  - `GET /getLoginSuccessUser`（历史登录成功账号下拉记忆）
  - `/web/user/toForgetPassword`、`/resolvent`、`/web/business/serviceGoods/buffetRenew/{account}`（到期自助续费）

### 2. SPA 初始化引导接口（`/spa/` 加载时观测，未登录下被后端重定向）
访问 `/spa/` 时前端自动调用以下初始化端点（均位于 `/web/api/` 前缀下）：
- `GET /web/api/common/getLoginUser`（返回 `302` 跳转 `/login`）
- `GET /web/api/v3/home/common/company/logo`
- `GET /web/api/v3/version/configs`
- `GET /web/api/v3/home/common/header-toolbar/status`
- `GET /web/api/v3/staff/index/city/selected`
- `GET /web/api/v3/home/menu/tree?treeType=1`（动态菜单树接口）
- `GET /web/api/v3/home/common/index/set`
- `GET /web/api/v3/tab-config`

### 3. 从预加载与引导分片中静态恢复的业务域端点（部分样本）

> 以下端点来自公开静态分片（`shared`、`centralized`、`32867`、`92386`、`79568`），仅代表静态代码引用，**请求/响应完整 Schema 与实际权限边界仍需登录后实测 HAR 确认**。

1. **房态与房源（合租 / 整租 / 集中式）**
   - 前端路由：`/renting/shared-house`、`/renting/exclusive-house`、`/renting/centralized-house`
   - 房态图与统计：`GET /v3/housing/diagram`、`GET /v3/room/diagram/joint`、`GET /v3/housing/statistics/housing_count`、`GET /v3/room/room_count`、`GET /v3/room/statistics`、`GET /v3/room/export`
   - 房源基础与拿房/房间编排：`GET /v3/housing/basic/{businessType}`、`GET /lease/v1/housing/detail/{businessType}/{id}`、`GET /v3/housing/max-house-code/{businessType}/...`、`/v3/housing/assign/room/*`（楼层房号、批量建房、子房间、合租排房）
   - **拿房审核机制**（从 UI 提示观测）：开启拿房审核后不可在房态直接录房，需先在「储备房源」发起拿房审核，审核通过后方可操作“签约”。
   - 物品配置与交割标准：`/v3/room/config/*`、`/v3/individuation/delivery/list/{businessType}`、`/v3/individuation/house/other/*`
   - 地方房管局监管对接线索：`/v3/fgj/nanning/house-off`
   - **日租/短租酒店模式**（在 `centralized` 分片中发现）：`/v3/hotel/*`、`/v3/hotel/order/*`、`/v3/hotel/tenants/*`、`/v3/hotel/calculator`（出现对接渠道标签：艺龙、东呈）

2. **租客、合同与电子签章（CA）**
   - 租客签约/续租/转租/退房校验与操作：`/v3/tenant/contract/create/check`、`/v3/tenant/renew/precondition/`、`/v3/tenant/sublease/state`、`/v3/tenant/checkout/check/record`、`/v3/tenants/export`、`/lease/v1/customer/sign`、`/lease/v1/customer/sign/renew`、`/v3/tenant/cohabit/*`（同住人实名校验/身份证识别）
   - 电子合同模板与多主体 CA 签章（`32867` 分片）：
     - 通用 CA 账户与授权人管理：`/v3/ca/contract/account/*`、`/v3/ca/contract/account/auth-person/*`、`/v3/ca/contract/template/signer-position/*`（企业实名、经办人短信/离线认证、无 CA 签署开关）
     - 第三方电子签渠道线索：**上上签（BestSign）** `/v3/contract/bestsign/*`、**惠签约（HuiQianYue）** `/v3/contract/huiqianyue/*`、通用 `/v3/contract/e-sign/*`、电子印章 `/v3/contract/seal/*`
   - 优惠券与定金电子收据：`/v3/tenant/coupon/*`、`/v3/deposit/receipts/*`

3. **财务、审批流与智能硬件**
   - 财务与欠费提示：`/v3/arrears/no-pay`、`/v3/expend/page/info/`、`/v3/expend/remake`、`/v3/income/max-log-index`
   - 动态表单/审批流引擎线索（`centralized` 分片）：`model/list/form`、`process/start/hasEnabledProcess`、`process/start/administrative`、`process/start/approval-type`
   - 智能硬件与迁移提醒（`92386`、`79568` 分片）：前端路由 `/renting/hardware-management`、`/system-settings/contract`；接口 `/v3/smart/devices/migration-reminder`、`/smart/device/yunding/pay-mode/*`（云丁电表预付费/后付费模式核对与批量切换）

---

## 四、当前未知项（需登录后抓包补齐）

1. **完整真实菜单树与 RBAC 权限体系**：`/web/api/v3/home/menu/tree?treeType=1` 的真实响应结构及老版 jQuery 页面 vs. 新版 Vue SPA 路由映射。
2. **核心接口真实请求参数与响应字段字典**：如房源/房间主表、租客/合同状态码、账单科目费用明细、分账/流水结构、工单流转状态。
3. **老版 `/web/*` 页面接口与新版 `/web/api/v3/*`、`/lease/v1/*`、`/contract/v1/*` 的边界分布**：目前 `app.77ecc720.js`（>2 MiB）及大量业务按需分片尚未展开，需要在登录态下按模块采集 HAR 后统一梳理。
