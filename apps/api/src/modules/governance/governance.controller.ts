import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApprovalDecisionRequestSchema,
  AUTH_CODES,
  CreateDictionaryItemRequestSchema,
  ERROR_CODES,
  UpdateDictionaryItemRequestSchema,
} from '@mengine/contracts';
import { DomainHttpException, paginated } from '../../common/http-envelope';
import { CurrentTenant, Public, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { GovernanceService } from './governance.service';

@Controller('api/v1')
export class GovernanceController {
  constructor(private readonly governanceService: GovernanceService) {}

  @Get('approvals')
  @RequirePermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW)
  async listApprovals(
    @CurrentTenant() tenant: TenantContext,
    @Query('bizScene') bizScene?: string,
    @Query('auditStatus') auditStatus?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.governanceService.listApprovals(
      tenant.companyId,
      { bizScene, auditStatus },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Get('approvals/:approvalId')
  @RequirePermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW)
  getApprovalDetail(@CurrentTenant() tenant: TenantContext, @Param('approvalId', ParseUUIDPipe) approvalId: string) {
    return this.governanceService.getApprovalDetail(tenant.companyId, approvalId);
  }

  @Post('approvals/:approvalId/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.APPROVAL_BUSINESS_DECIDE)
  decideApproval(
    @CurrentTenant() tenant: TenantContext,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
    @Body(new ZodValidationPipe(ApprovalDecisionRequestSchema))
    body: ReturnType<typeof ApprovalDecisionRequestSchema.parse>,
  ) {
    return this.governanceService.decideApproval(tenant, approvalId, body);
  }

  @Get('dictionaries/tree')
  getDictionaryTree(@CurrentTenant() tenant: TenantContext) {
    return this.governanceService.getDictionaryTree(tenant.companyId);
  }

  @Post('dictionaries/:dictCode/items')
  @RequirePermission(AUTH_CODES.SYSTEM_DICTIONARY_MANAGE)
  createDictionaryItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('dictCode') dictCode: string,
    @Body(new ZodValidationPipe(CreateDictionaryItemRequestSchema))
    body: ReturnType<typeof CreateDictionaryItemRequestSchema.parse>,
  ) {
    return this.governanceService.createDictionaryItem(tenant.companyId, dictCode, body);
  }

  @Patch('dictionaries/:dictCode/items/:itemId')
  @RequirePermission(AUTH_CODES.SYSTEM_DICTIONARY_MANAGE)
  updateDictionaryItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('dictCode') dictCode: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body(new ZodValidationPipe(UpdateDictionaryItemRequestSchema))
    body: ReturnType<typeof UpdateDictionaryItemRequestSchema.parse>,
  ) {
    return this.governanceService.updateDictionaryItem(tenant.companyId, dictCode, itemId, body);
  }

  @Get('audit-alerts')
  @RequirePermission(AUTH_CODES.APPROVAL_AUDIT_ALERT_ACK)
  listAuditAlerts(@CurrentTenant() tenant: TenantContext, @Query('isAcknowledged') isAcknowledged?: string) {
    const parsed = isAcknowledged === 'true' ? true : isAcknowledged === 'false' ? false : undefined;
    return this.governanceService.listAuditAlerts(tenant, parsed);
  }

  @Post('audit-alerts/:alertId/acknowledge')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.APPROVAL_AUDIT_ALERT_ACK)
  acknowledgeAuditAlert(@CurrentTenant() tenant: TenantContext, @Param('alertId', ParseUUIDPipe) alertId: string) {
    return this.governanceService.acknowledgeAuditAlert(tenant, alertId);
  }

  // ==========================================================================
  // Reserved Phase 2 Endpoints (IoT & Work Orders -> HTTP 501 stub)
  // ==========================================================================
  private throwPhase2Reserved(feature: string): never {
    throw new DomainHttpException(
      HttpStatus.NOT_IMPLEMENTED,
      ERROR_CODES.NOT_IMPLEMENTED_PHASE_2,
      `${feature} is reserved for Phase 2 implementation`,
    );
  }

  @Get('iot/devices')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  listSmartDevicesReserved() {
    this.throwPhase2Reserved('IoT smart device management');
  }

  @Post('iot/devices/:deviceId/commands')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  sendIotCommandReserved() {
    this.throwPhase2Reserved('IoT device command dispatch');
  }

  @Public()
  @Post('iot/webhooks/:brandNo')
  receiveIotWebhookReserved() {
    this.throwPhase2Reserved('IoT vendor webhook receiver');
  }

  @Get('work-orders')
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  listWorkOrdersReserved() {
    this.throwPhase2Reserved('Work order management');
  }

  @Post('work-orders')
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  createWorkOrderReserved() {
    this.throwPhase2Reserved('Work order creation');
  }

  @Post('work-orders/:orderId/post-to-finance')
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  postWorkOrderToFinanceReserved() {
    this.throwPhase2Reserved('Work order to finance posting');
  }
}
