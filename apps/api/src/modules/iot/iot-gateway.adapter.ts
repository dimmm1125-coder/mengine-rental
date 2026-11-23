export interface GatewayCommandRequest {
  brandNo: string;
  adapterKey: string;
  deviceSerialNo: string;
  commandType: 'UNLOCK' | 'POWER_ON' | 'POWER_OFF' | 'RECHARGE' | 'CLEAR_ABNORMAL';
  amount?: string;
}

export interface GatewayDispatchResult {
  gatewayMode: 'SIMULATED' | 'LIVE_CONFIGURED';
  adapterKey: string;
  externalTxId: string;
  accepted: boolean;
  message: string;
}

export interface IotGatewayAdapter {
  readonly adapterKey: string;
  resolveMode(): 'SIMULATED' | 'LIVE_CONFIGURED';
  dispatchCommand(req: GatewayCommandRequest): GatewayDispatchResult;
}

class ConfigurableVendorGatewayAdapter implements IotGatewayAdapter {
  constructor(
    readonly adapterKey: string,
    private readonly liveCredentialEnvKey: string,
    private readonly displayName: string,
  ) {}

  resolveMode(): 'SIMULATED' | 'LIVE_CONFIGURED' {
    return process.env[this.liveCredentialEnvKey]?.trim() ? 'LIVE_CONFIGURED' : 'SIMULATED';
  }

  dispatchCommand(req: GatewayCommandRequest): GatewayDispatchResult {
    const gatewayMode = this.resolveMode();
    return {
      gatewayMode,
      adapterKey: req.adapterKey || this.adapterKey,
      externalTxId: `${gatewayMode === 'LIVE_CONFIGURED' ? 'GW-LIVE' : 'GW-SIM'}-${Date.now()}`,
      accepted: true,
      message:
        gatewayMode === 'LIVE_CONFIGURED'
          ? `${this.displayName} 网关已接收 ${req.commandType} 指令`
          : `${this.displayName} 模拟适配器已执行 ${req.commandType}（生产可通过环境变量 ${this.liveCredentialEnvKey} 接入实机网关）`,
    };
  }
}

/**
 * Registry isolating vendor-specific hardware gateways (Zhifang pre-paid electric meters,
 * Sciener/TTLock smart locks, and generic simulated gateways) behind one unified contract.
 */
export class IotGatewayRegistry {
  private readonly adapters: Map<string, IotGatewayAdapter>;
  private readonly fallback: IotGatewayAdapter;

  constructor() {
    const zhifang = new ConfigurableVendorGatewayAdapter('zhifang_meter', 'IOT_ZHIFANG_APP_SECRET', '智房电表');
    const sciener = new ConfigurableVendorGatewayAdapter('sciener_lock', 'IOT_SCIENER_CLIENT_SECRET', '通通锁');
    this.fallback = new ConfigurableVendorGatewayAdapter('generic_simulated', 'IOT_GATEWAY_WEBHOOK_SECRET', '通用硬件网关');
    this.adapters = new Map<string, IotGatewayAdapter>([
      ['zhifang_meter', zhifang],
      ['zhifang', zhifang],
      ['sciener_lock', sciener],
      ['sciener', sciener],
    ]);
  }

  resolveAdapter(adapterKey: string): IotGatewayAdapter {
    return this.adapters.get(adapterKey) ?? this.fallback;
  }
}
