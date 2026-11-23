import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  AuditPayrollBatchRequestSchema,
  AUTH_CODES,
  ClockAttendanceRequestSchema,
  CloseWeChatComplainRequestSchema,
  CreateCheckoutSubleaseRequestSchema,
  CreateLandlordFeedbackRequestSchema,
  CreatePayrollBatchRequestSchema,
  CreateSystemAnnouncementSchema,
  CreateViewingRequestSchema,
  CreateWeChatComplainRequestSchema,
  CreateWechatListingRequestSchema,
  CreateWorkOrderRequestSchema,
  PostWorkOrderToFinanceRequestSchema,
  ProcessCheckoutSubleaseRequestSchema,
  ReplyLandlordFeedbackRequestSchema,
  SaveHomepageSettingsSchema,
  SaveWorkbenchViewSchema,
  TransitionWorkOrderRequestSchema,
  UpdateAttendanceRecordRequestSchema,
  UpdateViewingResultRequestSchema,
  UpdateWechatListingRequestSchema,
  UpdateWorkOrderRequestSchema,
  UpsertAttendanceRuleRequestSchema,
} from '@mengine/contracts';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { OperationsService } from './operations.service';
import { WorkbenchService } from './workbench.service';

@Controller('api/v1')
export class OperationsController {
  constructor(
    private readonly operationsService: OperationsService,
    private readonly workbenchService: WorkbenchService,
  ) {}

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

  @Get('wechat/payments')
  @RequirePermission(AUTH_CODES.FINANCE_BILL_VIEW)
  listWechatPayments(
    @CurrentTenant() tenant: TenantContext,
    @Query('channel') channel?: string,
    @Query('auditStatus') auditStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.operationsService.listWechatPayments(tenant.companyId, { channel, auditStatus, keyword });
  }

  @Get('wechat/landlord-feedbacks')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listLandlordFeedbacks(
    @CurrentTenant() tenant: TenantContext,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.operationsService.listLandlordFeedbacks(tenant.companyId, { status, category, keyword });
  }

  @Post('wechat/landlord-feedbacks')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  createLandlordFeedback(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateLandlordFeedbackRequestSchema))
    body: ReturnType<typeof CreateLandlordFeedbackRequestSchema.parse>,
  ) {
    return this.operationsService.createLandlordFeedback(tenant.companyId, body);
  }

  @Post('wechat/landlord-feedbacks/:id/reply')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  replyLandlordFeedback(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReplyLandlordFeedbackRequestSchema))
    body: ReturnType<typeof ReplyLandlordFeedbackRequestSchema.parse>,
  ) {
    return this.operationsService.replyLandlordFeedback(tenant, id, body);
  }

  @Delete('wechat/landlord-feedbacks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  deleteLandlordFeedback(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.operationsService.deleteLandlordFeedback(tenant.companyId, id);
  }

  @Get('wechat/listings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listWechatListings(
    @CurrentTenant() tenant: TenantContext,
    @Query('publishStatus') publishStatus?: string,
    @Query('channel') channel?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.operationsService.listWechatListings(tenant.companyId, { publishStatus, channel, keyword });
  }

  @Post('wechat/listings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createWechatListing(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateWechatListingRequestSchema))
    body: ReturnType<typeof CreateWechatListingRequestSchema.parse>,
  ) {
    return this.operationsService.createWechatListing(tenant, body);
  }

  @Patch('wechat/listings/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updateWechatListing(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateWechatListingRequestSchema))
    body: ReturnType<typeof UpdateWechatListingRequestSchema.parse>,
  ) {
    return this.operationsService.updateWechatListing(tenant, id, body);
  }

  @Delete('wechat/listings/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deleteWechatListing(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.operationsService.deleteWechatListing(tenant.companyId, id);
  }

  // ============================================================================
  // HR Overview, Attendance & 3-Split Payroll Engine
  // ============================================================================
  @Get('hr/overview')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  getHrOverview(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.getHrOverview(tenant.companyId);
  }

  @Get('hr/attendance/rules')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  getAttendanceRules(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.getAttendanceRules(tenant.companyId);
  }

  @Put('hr/attendance/rules')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  upsertAttendanceRules(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(UpsertAttendanceRuleRequestSchema))
    body: ReturnType<typeof UpsertAttendanceRuleRequestSchema.parse>,
  ) {
    return this.operationsService.upsertAttendanceRules(tenant, body);
  }

  @Get('hr/attendance')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  getAttendanceDashboard(
    @CurrentTenant() tenant: TenantContext,
    @Query('month') month?: string,
    @Query('storeId') storeId?: string,
    @Query('memberId') memberId?: string,
    @Query('status') status?: string,
  ) {
    return this.operationsService.getAttendanceDashboard(tenant.companyId, { month, storeId, memberId, status });
  }

  @Post('hr/attendance/clock')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  clockAttendance(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(ClockAttendanceRequestSchema))
    body: ReturnType<typeof ClockAttendanceRequestSchema.parse>,
  ) {
    return this.operationsService.clockAttendance(tenant, body);
  }

  @Patch('hr/attendance/:id')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  updateAttendanceRecord(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateAttendanceRecordRequestSchema))
    body: ReturnType<typeof UpdateAttendanceRecordRequestSchema.parse>,
  ) {
    return this.operationsService.updateAttendanceRecord(tenant.companyId, id, body);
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
  // QFT Boss Dashboard & Analytics Reports
  // ============================================================================
  @Get('reports/dashboard')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getDashboardData(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.getDashboardData(tenant);
  }

  @Get('reports/summary')
  @RequirePermission(AUTH_CODES.FINANCE_BILL_VIEW)
  getReportsSummary(
    @CurrentTenant() tenant: TenantContext,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('storeId') storeId?: string,
    @Query('businessType') businessType?: string,
    @Query('salesmanMemberId') salesmanMemberId?: string,
  ) {
    return this.operationsService.getReportsSummary(tenant, { startDate, endDate, storeId, businessType, salesmanMemberId });
  }

  @Get('reports/operation-analytics')
  @RequirePermission(AUTH_CODES.FINANCE_BILL_VIEW)
  getOperationAnalytics(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId') storeId?: string,
    @Query('businessType') businessType?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.operationsService.getOperationAnalytics(tenant, { storeId, businessType, keyword });
  }

  // ============================================================================
  // QFT 1:1 Workbench Overview, Role/Custom Views, Home Settings, Announcements & Todos
  // ============================================================================
  @Get('workbench/overview')
  getWorkbenchOverview(
    @CurrentTenant() tenant: TenantContext,
    @Query('role') role?: string,
    @Query('futureRecvDays') futureRecvDaysStr?: string,
    @Query('futurePayDays') futurePayDaysStr?: string,
  ) {
    return this.workbenchService.getOverview(tenant, {
      role,
      futureRecvDays: futureRecvDaysStr ? Number(futureRecvDaysStr) : undefined,
      futurePayDays: futurePayDaysStr ? Number(futurePayDaysStr) : undefined,
    });
  }

  @Get('workbench/views')
  listWorkbenchViews(@CurrentTenant() tenant: TenantContext) {
    return this.workbenchService.listViews(tenant);
  }

  @Post('workbench/views')
  createWorkbenchView(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(SaveWorkbenchViewSchema))
    body: ReturnType<typeof SaveWorkbenchViewSchema.parse>,
  ) {
    return this.workbenchService.createCustomView(tenant, body);
  }

  @Put('workbench/views/:viewKey')
  saveWorkbenchView(
    @CurrentTenant() tenant: TenantContext,
    @Param('viewKey') viewKey: string,
    @Body(new ZodValidationPipe(SaveWorkbenchViewSchema))
    body: ReturnType<typeof SaveWorkbenchViewSchema.parse>,
  ) {
    return this.workbenchService.saveView(tenant, viewKey, body);
  }

  @Delete('workbench/views/:id')
  deleteWorkbenchView(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.workbenchService.deleteCustomView(tenant, id);
  }

  @Get('workbench/home-settings')
  getWorkbenchHomeSettings(@CurrentTenant() tenant: TenantContext) {
    return this.workbenchService.getHomeSettings(tenant);
  }

  @Put('workbench/home-settings')
  saveWorkbenchHomeSettings(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(SaveHomepageSettingsSchema))
    body: ReturnType<typeof SaveHomepageSettingsSchema.parse>,
  ) {
    return this.workbenchService.saveHomeSettings(tenant, body);
  }

  @Post('workbench/announcements')
  createWorkbenchAnnouncement(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateSystemAnnouncementSchema))
    body: ReturnType<typeof CreateSystemAnnouncementSchema.parse>,
  ) {
    return this.workbenchService.createAnnouncement(tenant, body);
  }

  @Delete('workbench/announcements/:id')
  deleteWorkbenchAnnouncement(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.workbenchService.deleteAnnouncement(tenant, id);
  }

  @Post('workbench/todos/:id/read')
  @HttpCode(HttpStatus.OK)
  markWorkbenchTodoRead(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('source') source?: string,
  ) {
    return this.workbenchService.markTodoRead(tenant, id, source);
  }

  @Delete('workbench/todos/:id')
  deleteWorkbenchTodo(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('source') source?: string,
  ) {
    return this.workbenchService.deleteTodo(tenant, id, source);
  }
}
