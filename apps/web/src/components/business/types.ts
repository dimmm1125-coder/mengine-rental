export interface BusinessQuotaRow {
  id: string;
  quotaType: string;
  quotaLabel: string;
  totalPurchased: number;
  usedAmount: number;
  reservedAmount: number;
  remainingAmount: number;
  expiresAt: string | null;
}

export interface BusinessSkuRow {
  skuCode: string;
  orderCategory: 'ONLINE_STORE' | 'RECHARGE';
  skuName: string;
  subTitle: string;
  specLabel: string;
  unitPrice: string;
  unitLabel: string;
  quotaType: string | null;
  quotaPerUnit: number;
  tag: string;
}

export interface BusinessOrderRow {
  id: string;
  orderNo: string;
  orderCategory: string;
  skuCode: string;
  skuName: string;
  quotaType: string | null;
  quotaLabel: string | null;
  quotaDelta: number;
  quantity: number;
  unitPrice: string;
  totalAmount: string;
  payChannel: string;
  payStatus: 'UNPAID' | 'PAID' | 'CANCELLED' | 'REFUNDED';
  paySerialNo: string | null;
  invoiceStatus: 'NONE' | 'REQUESTED' | 'ISSUED';
  operatorName: string;
  paidAt: string | null;
  remark: string | null;
  createdAt: string;
}

export interface BusinessAppRow {
  appCode: string;
  appName: string;
  appCategory: string;
  providerName: string;
  pricingMode: string;
  description: string;
  highlights: string[];
  subStatus: 'UNSUBSCRIBED' | 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'DISABLED';
  expiresAt: string | null;
  activatedByName: string | null;
}

export interface BusinessOverviewPayload {
  summary: {
    quotaTypesCount: number;
    totalOrdersCount: number;
    paidOrdersCount: number;
    unpaidOrdersCount: number;
    totalSpendAmount: string;
    activeAppsCount: number;
  };
  quotas: BusinessQuotaRow[];
  recentTransactions: Array<{
    id: string;
    quotaType: string;
    quotaLabel: string;
    delta: number;
    balanceAfter: number;
    bizRefType: string;
    bizRefId: string | null;
    remark: string | null;
    createdAt: string;
  }>;
  storeCatalog: BusinessSkuRow[];
  rechargeCatalog: BusinessSkuRow[];
  appCatalog: BusinessAppRow[];
  orders: BusinessOrderRow[];
}
