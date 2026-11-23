import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  ApprovalDecisionRequestSchema,
  AUTH_CODES,
  CreateDictionaryItemRequestSchema,
  SimulateSmsRequestSchema,
  UpdateDictionaryItemRequestSchema,
  UpsertSmsTemplateRequestSchema,
  UpsertWechatConfigRequestSchema,
} from '@mengine/contracts';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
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

  @Get('approvals/scene-counts')
  @RequirePermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW)
  getApprovalSceneCounts(@CurrentTenant() tenant: TenantContext) {
    return this.governanceService.getApprovalSceneCounts(tenant.companyId);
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

  @Get('settings/sms-templates')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  listSmsTemplates(@CurrentTenant() tenant: TenantContext) {
    return this.governanceService.listSmsTemplates(tenant.companyId);
  }

  @Put('settings/sms-templates/:templateCode')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  upsertSmsTemplate(
    @CurrentTenant() tenant: TenantContext,
    @Param('templateCode') templateCode: string,
    @Body(new ZodValidationPipe(UpsertSmsTemplateRequestSchema))
    body: ReturnType<typeof UpsertSmsTemplateRequestSchema.parse>,
  ) {
    return this.governanceService.upsertSmsTemplate(tenant, templateCode, body);
  }

  @Post('settings/sms-templates/simulate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  simulateSmsSend(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(SimulateSmsRequestSchema))
    body: ReturnType<typeof SimulateSmsRequestSchema.parse>,
  ) {
    return this.governanceService.simulateSmsSend(tenant, body);
  }

  @Get('settings/wechat-config')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  getWechatConfig(@CurrentTenant() tenant: TenantContext) {
    return this.governanceService.getWechatConfig(tenant.companyId);
  }

  @Put('settings/wechat-config')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  upsertWechatConfig(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(UpsertWechatConfigRequestSchema))
    body: ReturnType<typeof UpsertWechatConfigRequestSchema.parse>,
  ) {
    return this.governanceService.upsertWechatConfig(tenant, body);
  }
}
