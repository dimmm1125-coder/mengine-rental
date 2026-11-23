import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  AuditPayrollBatchRequestSchema,
  AUTH_CODES,
  CloseWeChatComplainRequestSchema,
  CreateCheckoutSubleaseRequestSchema,
  CreatePayrollBatchRequestSchema,
  CreateViewingRequestSchema,
  CreateWeChatComplainRequestSchema,
  CreateWorkOrderRequestSchema,
  PostWorkOrderToFinanceRequestSchema,
  ProcessCheckoutSubleaseRequestSchema,
  TransitionWorkOrderRequestSchema,
  UpdateViewingResultRequestSchema,
  UpdateWorkOrderRequestSchema,
} from '@mengine/contracts';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { OperationsService } from './operations.service';

@Controller('api/v1')
export class OperationsController {
  constructor(private readonly operationsService: OperationsService) {}

  // ============================================================================
  // Omni-channel Work Orders (Repair / Cleaning / Patrol)
  // ============================================================================
  @Get('work-orders/summary')
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  getWorkOrderSummary(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.getWorkOrderSummary(tenant.companyId);
  }

  @Get('work-orders')
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  async listWorkOrders(
    @CurrentTenant() tenant: TenantContext,
    @Query('source') source?: string,
    @Query('kind') kind?: string,
    @Query('orderStatus') orderStatus?: string,
    @Query('creditPostStatus') creditPostStatus?: string,
    @Query('storeId') storeId?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.operationsService.listWorkOrders(
      tenant.companyId,
      { source, kind, orderStatus, creditPostStatus, storeId },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Post('work-orders')
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  createWorkOrder(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateWorkOrderRequestSchema))
    body: ReturnType<typeof CreateWorkOrderRequestSchema.parse>,
  ) {
    return this.operationsService.createWorkOrder(tenant, body);
  }

  @Patch('work-orders/:orderId')
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  updateWorkOrder(
    @CurrentTenant() tenant: TenantContext,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body(new ZodValidationPipe(UpdateWorkOrderRequestSchema))
    body: ReturnType<typeof UpdateWorkOrderRequestSchema.parse>,
  ) {
    return this.operationsService.updateWorkOrder(tenant, orderId, body);
  }

  @Delete('work-orders/:orderId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  async deleteWorkOrder(@CurrentTenant() tenant: TenantContext, @Param('orderId', ParseUUIDPipe) orderId: string) {
    await this.operationsService.deleteWorkOrder(tenant, orderId);
  }

  @Post('work-orders/:orderId/transition')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  transitionWorkOrder(
    @CurrentTenant() tenant: TenantContext,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body(new ZodValidationPipe(TransitionWorkOrderRequestSchema))
    body: ReturnType<typeof TransitionWorkOrderRequestSchema.parse>,
  ) {
    return this.operationsService.transitionWorkOrder(tenant, orderId, body);
  }

  @Post('work-orders/:orderId/post-to-finance')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  postWorkOrderToFinance(
    @CurrentTenant() tenant: TenantContext,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body(new ZodValidationPipe(PostWorkOrderToFinanceRequestSchema))
    body: ReturnType<typeof PostWorkOrderToFinanceRequestSchema.parse>,
  ) {
    return this.operationsService.postWorkOrderToFinance(tenant, orderId, body);
  }

  // ============================================================================
  // WeChat Services (Complains / Viewings / Checkout & Sublease Requests)
  // ============================================================================
  @Get('wechat/complains')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listComplains(@CurrentTenant() tenant: TenantContext, @Query('complainKind') complainKind?: string) {
    return this.operationsService.listComplains(tenant.companyId, complainKind);
  }

  @Post('wechat/complains')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  createComplain(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateWeChatComplainRequestSchema))
    body: ReturnType<typeof CreateWeChatComplainRequestSchema.parse>,
  ) {
    return this.operationsService.createComplain(tenant.companyId, body);
  }

  @Post('wechat/complains/:id/handle')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  handleComplain(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.operationsService.handleComplain(tenant, id);
  }

  @Post('wechat/complains/:id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  closeComplain(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(CloseWeChatComplainRequestSchema))
    body: ReturnType<typeof CloseWeChatComplainRequestSchema.parse>,
  ) {
    return this.operationsService.closeComplain(tenant, id, body.visitResultText);
  }

  @Get('wechat/viewings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listViewings(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.listViewings(tenant.companyId);
  }

  @Post('wechat/viewings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  createViewing(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateViewingRequestSchema))
    body: ReturnType<typeof CreateViewingRequestSchema.parse>,
  ) {
    return this.operationsService.createViewing(tenant.companyId, body);
  }

  @Post('wechat/viewings/:id/result')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  updateViewingResult(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateViewingResultRequestSchema))
    body: ReturnType<typeof UpdateViewingResultRequestSchema.parse>,
  ) {
    return this.operationsService.updateViewingResult(tenant.companyId, id, body.resultCode, body.resultRemark);
  }

  @Post('wechat/viewings/:id/issue-temp-password')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  issueViewingTempPassword(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.operationsService.issueViewingTempPassword(tenant, id);
  }

  @Get('wechat/checkout-requests')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listCheckoutRequests(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.listCheckoutSubleaseRequests(tenant.companyId);
  }

  @Post('wechat/checkout-requests')
  @RequirePermission(AUTH_CODES.CONTRACT_TREATY_VIEW)
  createCheckoutRequest(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateCheckoutSubleaseRequestSchema))
    body: ReturnType<typeof CreateCheckoutSubleaseRequestSchema.parse>,
  ) {
    return this.operationsService.createCheckoutSubleaseRequest(tenant, body);
  }

  @Post('wechat/checkout-requests/:id/process')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.CONTRACT_TREATY_CHECKOUT)
  processCheckoutRequest(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ProcessCheckoutSubleaseRequestSchema))
    body: ReturnType<typeof ProcessCheckoutSubleaseRequestSchema.parse>,
  ) {
    return this.operationsService.processCheckoutSubleaseRequest(tenant, id, body);
  }

  // ============================================================================
  // HR Overview & 3-Split Payroll Engine
  // ============================================================================
  @Get('hr/overview')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  getHrOverview(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.getHrOverview(tenant.companyId);
  }

  @Get('hr/payrolls')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  listPayrolls(@CurrentTenant() tenant: TenantContext, @Query('salaryMonth') salaryMonth?: string) {
    return this.operationsService.listPayrolls(tenant.companyId, salaryMonth);
  }

  @Post('hr/payrolls')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  createPayrollBatch(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreatePayrollBatchRequestSchema))
    body: ReturnType<typeof CreatePayrollBatchRequestSchema.parse>,
  ) {
    return this.operationsService.createPayrollBatch(tenant.companyId, body);
  }

  @Post('hr/payrolls/:id/audit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  auditPayrollBatch(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AuditPayrollBatchRequestSchema))
    body: ReturnType<typeof AuditPayrollBatchRequestSchema.parse>,
  ) {
    return this.operationsService.auditPayrollBatch(tenant.companyId, id, body.stage, body.decision);
  }

  // ============================================================================
  // QFT Boss Dashboard & 4 Analytics Reports
  // ============================================================================
  @Get('reports/dashboard')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getDashboardData(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.getDashboardData(tenant);
  }

  @Get('reports/summary')
  @RequirePermission(AUTH_CODES.FINANCE_BILL_VIEW)
  getReportsSummary(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.getReportsSummary(tenant);
  }
}
