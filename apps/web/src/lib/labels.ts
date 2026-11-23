export interface BadgeStyle {
  label: string;
  className: string;
}

const BADGE_BASE = 'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium';

export const BUSINESS_TYPE_LABELS: Record<string, string> = {
  CENTRALIZED: '集中式',
  WHOLE: '整租',
  JOINT: '合租',
};

export const ROOM_LEASE_BADGES: Record<string, BadgeStyle> = {
  VACANT: { label: '空置可租', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  RESERVED: { label: '已交定金', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  LEASED: { label: '在租中', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  EXPIRED: { label: '合同到期', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
};

export const CONTRACT_STATUS_BADGES: Record<string, BadgeStyle> = {
  DRAFT: { label: '草稿', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
  PENDING_BEFORE_AUDIT: { label: '待签前审', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  TO_BE_SIGNED: { label: '待签署', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  PENDING_AFTER_AUDIT: { label: '待签后复核', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  RECTIFYING: { label: '异常整改冻结', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
  ACTIVE: { label: '履约中', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  CHECKING_OUT: { label: '退房清算中', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  SETTLED_CLOSED: { label: '已结清归档', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
  TERMINATED: { label: '已作废终止', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
};

export const AUDIT_GATE_LABELS: Record<string, string> = {
  NOT_REQUIRED: '免审',
  PENDING: '待审',
  APPROVED: '通过',
  REJECTED: '驳回',
};

export const BILL_STATUS_BADGES: Record<string, BadgeStyle> = {
  PENDING: { label: '待平账', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  OVERDUE: { label: '已逾期', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
  PARTIAL: { label: '部分结清', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  SETTLED: { label: '已结清', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  CANCELLED: { label: '已作废', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
  BAD_DEBT: { label: '坏账挂起', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
};

export const READ_SYNC_LABELS: Record<string, string> = {
  SYNCED: '正常',
  PENDING_SYNC: '待更新',
  FAILED: '待处理',
};

export const FLOW_STAGE_BADGES: Record<string, BadgeStyle> = {
  PENDING: { label: '待审', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
  APPROVED: { label: '已通过', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  REJECTED: { label: '已驳回', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
  SKIPPED: { label: '已跳过', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#8b8fa3]` },
};

export const PAYOUT_STATUS_BADGES: Record<string, BadgeStyle> = {
  QUEUED: { label: '排队出款中', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  PROCESSING: { label: '通道划拨中', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  SUCCESS: { label: '代付成功', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  BANK_RETURNED_FAILED: { label: '银行退票失败', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
  CANCELLED: { label: '已取消', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
};

export const APPROVAL_SCENE_LABELS: Record<string, string> = {
  TENANT_BEFORE_SIGN: '租客租前审',
  TENANT_AFTER_SIGN: '租客租后审',
  LANDLORD_BEFORE_SIGN: '房东租前审',
  LANDLORD_AFTER_SIGN: '房东租后审',
  TENANT_CHECKOUT: '租客退房审',
  LANDLORD_CHECKOUT: '房东退房审',
  DELIVERY_ORDER: '交割单审批',
  COUPON_GRANT: '代金券审批',
  EARNEST_REFUND: '定金退款审',
  EARNEST_REGISTER: '定金登记审',
  RESERVE_HOUSING: '储备拿房审',
  REPAIR_PRE_AUDIT: '报修前置审',
  REPAIR_CREDIT_POST: '维修入账审',
};

export const APPROVAL_STATUS_BADGES: Record<string, BadgeStyle> = {
  PENDING: { label: '待审批', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  IN_REVIEW: { label: '会签转交中', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  APPROVED: { label: '已通过', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  REJECTED: { label: '已驳回', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
  CANCELLED: { label: '已撤销', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
};

export const QUOTA_LABELS: Record<string, string> = {
  ROOM_COUNT: '可用房源间数',
  SMS_COUNT: '短信发送额度',
  ELECTRONIC_CONTRACT: '电子合同签署份数',
  THIRD_PARTY_CONTRACT: '第三方合同份数',
  IMAGE_COUNT: '房源图床张数',
  FACE_RECOGNITION: '人脸识别核验次数',
  REALNAME_CERT: '实名认证次数',
  ROOM_VIDEO: '房源视频额度',
  PERSON_REPORT: '流动性申报查验',
  INVOICE_SUBJECT: '开票主体授权数',
};

export const DATA_RANGE_LABELS: Record<string, string> = {
  SELF: '仅本人负责',
  GROUP: '所在门店分组',
  STORE: '所属门店',
  CITY: '同城跨门店',
  COMPANY: '全企业范围',
};

export const RULE_DOMAIN_LABELS: Record<string, string> = {
  RENTAL_DEFAULT: '租赁默认业务参数',
  REALNAME_VERIFY: '实名与人脸核验策略',
  CRM_PROTECT: '公私客与盘源保护',
  FINANCE_POLICY: '财务审复与红冲风控',
  AUDIT_GATE: '签前/签后双门审核',
  APPROVAL_WORKFLOW: '审批节点开启配置',
  LIST_VIEW: '列表默认规则',
  WECHAT_CONFIG: '微信公众号与小程序设置',
  HR_ATTENDANCE: '人事考勤规则',
};

export const SCOPE_TIER_LABELS: Record<string, string> = {
  COMPANY: '企业基准层',
  STORE: '门店覆写层',
  COMMUNITY: '小区覆写层',
  ROOM: '单间覆写层',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  wechat_pay: '微信线上支付',
  alipay: '支付宝',
  bank_transfer: '银行对公/对私转账',
  cash: '现金收讫',
};

export const SNAPSHOT_KEY_LABELS: Record<string, string> = {
  contractNo: '合同编号',
  address: '物业地址',
  counterpartyName: '签约对象',
  rentPrice: '月租金 (元)',
  depositMoney: '押金 (元)',
};

export const FIELD_PERMISSION_LABELS: Array<{ key: string; label: string }> = [
  { key: 'viewHouseJoePrice', label: '查看业主收房底价' },
  { key: 'viewTenantsPhone', label: '查看签约人完整手机号' },
  { key: 'viewTenantsName', label: '查看签约人完整姓名' },
  { key: 'viewIdCard', label: '查看证件原件号' },
  { key: 'viewLeasePrice', label: '查看出房成交价' },
  { key: 'viewTenantsDepositMoney', label: '查看租客押金金额' },
  { key: 'viewHouseDepositMoney', label: '查看业主押金金额' },
];

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  APPLIED: '待开票',
  ISSUING: '开票中',
  ISSUED: '已开票',
  RED_OFFSET: '已红冲',
  FAILED: '开票失败',
  CANCELLED: '已取消',
};

export const AUDIT_ALERT_TYPE_LABELS: Record<string, string> = {
  FLOW_REVERSED: '流水红冲',
  BILL_AMOUNT_MODIFIED: '账单改价',
  BILL_DELETED: '账单作废',
};

export const ONLINE_STATE_LABELS: Record<string, string> = {
  ONLINE: '在线',
  OFFLINE: '离线',
};

// ============================================================================
// QFT Extended Parity Badges & Semantic Labels (IoT, WorkOrder, CRM, WeChat, HR)
// ============================================================================

export const IOT_DEVICE_TYPE_LABELS: Record<string, string> = {
  SMART_LOCK: '智能门锁',
  ELECTRICITY_METER: '智能电表',
  COLD_WATER_METER: '智能冷水表',
  HOT_WATER_METER: '智能热水表',
  GATEWAY_COLLECTOR: '采集器/网关',
  GAS_METER: '智能燃气表',
};

export const WORK_ORDER_KIND_LABELS: Record<string, string> = {
  REPAIR: '工程维修',
  CLEANING: '退租/日常保洁',
  PATROL: '例行巡房',
};

export const WORK_ORDER_SOURCE_LABELS: Record<string, string> = {
  PC: 'PC 后台登记',
  APP: '管家 App',
  WECHAT_TENANT: '微信租客报修',
  SYSTEM_AUTO: '系统自动触发',
};

export const WORK_ORDER_STATUS_BADGES: Record<string, BadgeStyle> = {
  PRE_AUDIT_PENDING: { label: '待客服审核', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  SUBMITTED: { label: '待派单', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  DISPATCHED: { label: '已派工待接单', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  IN_PROGRESS: { label: '上门维修中', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  COMPLETED_WAIT_CONFIRM: { label: '待交差验收', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  POSTED_TO_FINANCE: { label: '已财务入账', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  CLOSED_ARCHIVED: { label: '已回访归档', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
  CANCELLED: { label: '已取消', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
};

export const WORK_ORDER_RESPONSIBILITY_LABELS: Record<string, string> = {
  COMPANY: '公司承担',
  TENANT: '租客承担(转应收)',
  LANDLORD: '房东承担(扣款)',
  THIRD_PARTY: '第三方质保/物业',
};

export const CREDIT_POST_LABELS: Record<string, BadgeStyle> = {
  UNPOSTED: { label: '未入账', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
  PENDING_POST: { label: '待财务入账', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  POSTED: { label: '已生成账单', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  WAIVED: { label: '免记账', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#8b8fa3]` },
};

export const RESERVE_PLATE_BADGES: Record<string, BadgeStyle> = {
  PRIVATE: { label: '私盘保护', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  PUBLIC: { label: '公盘共享', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
};

export const CLIENT_STATE_BADGES: Record<string, BadgeStyle> = {
  FOLLOWING: { label: '跟进中', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  BOOKED: { label: '已约看房', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  SIGNED: { label: '已成交签约', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  LOST: { label: '已流失归公', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
};

export const URGENCY_LABELS: Record<string, string> = {
  HIGH: '紧急(1周内入住)',
  MEDIUM: '一般(1个月内)',
  LOW: '观望储备',
};

export const WECHAT_CHECKOUT_STATUS_BADGES: Record<string, BadgeStyle> = {
  PENDING: { label: '待审核', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  IN_PROGRESS: { label: '办理交接中', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
  APPROVED: { label: '已打标待办', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  REJECTED: { label: '已驳回', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
};

export const WECHAT_VIEWING_RESULT_LABELS: Record<string, string> = {
  INTENDED: '有意向',
  RESERVED: '已下定签约',
  NO_INTEREST: '暂不合适',
};

export const CHECKOUT_TYPE_LABELS: Record<string, string> = {
  normal_expire: '正常到期退房',
  early_breach: '提前违约退房',
  negotiated: '协商解除退房',
  sublease: '转租换签退房',
  tenant_apply: '微信自助退房',
};

export const ATTENDANCE_STATUS_BADGES: Record<string, BadgeStyle> = {
  NORMAL: { label: '正常', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  LATE: { label: '迟到', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  EARLY_LEAVE: { label: '早退', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  ABSENT: { label: '缺卡', className: `${BADGE_BASE} border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]` },
  LEAVE: { label: '请假', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
  FIELD_WORK: { label: '外勤打卡', className: `${BADGE_BASE} border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]` },
};

export const ATTENDANCE_CLOCK_MODE_LABELS: Record<string, string> = {
  APP_GPS: '管家 App 定位',
  QR_SCAN: '门店扫码',
  FACE: '人脸识别',
  MANUAL_FIX: '人工补卡修正',
};

export const LANDLORD_FEEDBACK_STATUS_BADGES: Record<string, BadgeStyle> = {
  PENDING: { label: '待回复', className: `${BADGE_BASE} border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]` },
  REPLIED: { label: '已回复', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  CLOSED: { label: '已完结', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
};

export const LANDLORD_FEEDBACK_CATEGORY_LABELS: Record<string, string> = {
  SETTLEMENT: '租金结算咨询',
  MAINTENANCE: '房源检修报修',
  CONTRACT: '托管合同事宜',
  SERVICE: '管家服务评价',
  OTHER: '其他反馈',
};

export const LISTING_CHANNEL_LABELS: Record<string, string> = {
  WECHAT: '微信找房小程序',
  XIANYU: '闲鱼租房',
  WUBA_58: '58 同城/安居客',
};

export const LISTING_STATUS_BADGES: Record<string, BadgeStyle> = {
  PUBLISHED: { label: '上架推广中', className: `${BADGE_BASE} border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]` },
  UNLISTED: { label: '已下架', className: `${BADGE_BASE} border-[#dce4ec] bg-[#f3f6fa] text-[#526077]` },
};

export const IOT_METER_EVENT_LABELS: Record<string, string> = {
  READING_SYNC: '抄表同步',
  RECHARGE: '购电充值',
  POWER_OFF: '远程断闸',
  POWER_ON: '远程合闸',
  PRICE_CHANGE: '单价校准',
  ABNORMAL_DETECTED: '异常告警',
  ABNORMAL_RESOLVED: '异常消警',
  MANUAL_SETTLE: '手工抄表结算',
};

export const ROOM_AUDIT_ACTION_LABELS: Record<string, string> = {
  ROOM_PRICE_UPDATED: '单间调价',
  ROOM_BATCH_PRICING: '批量调价',
  ROOM_FLAGS_UPDATED: '房态打标/洁净/锁房变更',
  ROOM_INFO_UPDATED: '房间基础信息修改',
  ROOM_MEDIA_UPLOADED: '上传房源媒体',
  ROOM_MEDIA_DELETED: '删除房源媒体',
};

export const ROOM_FOLLOW_TYPE_LABELS: Record<string, string> = {
  GENERAL: '日常跟进',
  TENANT_COMM: '租客沟通',
  VIEWING: '带看回访',
  PRICE_ADJUST: '调价/推广',
  MAINTENANCE: '维修排查',
};

export const ROOM_MEMO_PRIORITY_LABELS: Record<string, string> = {
  LOW: '低',
  NORMAL: '普通',
  HIGH: '紧急/高优',
};

export const ROOM_MEDIA_SPACE_TAGS: Array<{ value: string; label: string }> = [
  { value: '卧室', label: '卧室' },
  { value: '客厅', label: '客厅' },
  { value: '厨房', label: '厨房' },
  { value: '卫生间', label: '卫生间' },
  { value: '阳台', label: '阳台' },
  { value: '公共区', label: '公共区' },
  { value: '门头', label: '门头' },
  { value: '其他', label: '其他' },
];

export const RENT_TYPE_LABELS: Record<string, string> = {
  TENANT_RECEIVABLE: '租客合同 (出房)',
  LANDLORD_PAYABLE: '房东合同 (收房)',
};
