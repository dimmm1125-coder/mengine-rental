import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  AuditPromotionListingSchema,
  AUTH_CODES,
  CreateBusinessOrderSchema,
  CreateCapitalSupervisionSchema,
  CreateCouponCampaignSchema,
  CreatePromotionListingSchema,
  CreateTenant58OrderSchema,
  IssueCouponSchema,
  PayBusinessOrderSchema,
  ReleaseCapitalSupervisionSchema,
  ReportCapitalSupervisionSchema,
  ToggleBusinessAppSchema,
  UpdateCouponCampaignSchema,
  UpdateTenant58OrderStatusSchema,
  UpsertPromotionChannelSchema,
  UseCouponSchema,
} from '@mengine/contracts';
import { EXCEL_MIME_XLSX } from '../../common/excel.util';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { QftMarketingBusinessService } from './qft-marketing-business.service';

@Controller('api/v1')
export class MarketingBusinessController {
  constructor(private readonly service: QftMarketingBusinessService) {}

  // ============================================================================
  // 1. 营销推广 · 代金券
  // ============================================================================
  @Get('marketing/coupons')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listCoupons(
    @CurrentTenant() tenant: TenantContext,
    @Query('campaignId') campaignId?: string,
    @Query('issueStatus') issueStatus?: string,
    @Query('status') status?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.listCouponsOverview(tenant.companyId, { campaignId, issueStatus, status, keyword });
  }

  @Post('marketing/coupons/campaigns')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createCouponCampaign(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateCouponCampaignSchema))
    body: ReturnType<typeof CreateCouponCampaignSchema.parse>,
  ) {
    return this.service.createCouponCampaign(tenant, body);
  }

  @Patch('marketing/coupons/campaigns/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updateCouponCampaign(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateCouponCampaignSchema))
    body: ReturnType<typeof UpdateCouponCampaignSchema.parse>,
  ) {
    return this.service.updateCouponCampaign(tenant, id, body);
  }

  @Delete('marketing/coupons/campaigns/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deleteCouponCampaign(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteCouponCampaign(tenant.companyId, id);
  }

  @Get('marketing/coupons/issues/export')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async exportCouponIssues(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('campaignId') campaignId?: string,
    @Query('issueStatus') issueStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportCouponIssuesXlsx(tenant.companyId, { campaignId, issueStatus, keyword });
    const fileName = encodeURIComponent(`代金券发放核销明细_${new Date().toISOString().slice(0, 10)}.xlsx`);
    reply
      .header('Content-Type', EXCEL_MIME_XLSX)
      .header('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`)
      .send(buffer);
  }

  @Post('marketing/coupons/issues')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  issueCoupon(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(IssueCouponSchema))
    body: ReturnType<typeof IssueCouponSchema.parse>,
  ) {
    return this.service.issueCoupon(tenant, body);
  }

  @Post('marketing/coupons/issues/:id/use')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  useCoupon(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UseCouponSchema))
    body: ReturnType<typeof UseCouponSchema.parse>,
  ) {
    return this.service.useCoupon(tenant, id, body);
  }

  @Post('marketing/coupons/issues/:id/void')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  voidCoupon(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.voidCoupon(tenant, id);
  }

  // ============================================================================
  // 2. 营销推广 · 房源推广 & 出房通 & 发房审核
  // ============================================================================
  @Get('marketing/promotion')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listPromotion(
    @CurrentTenant() tenant: TenantContext,
    @Query('channelCode') channelCode?: string,
    @Query('publishStatus') publishStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.listPromotionOverview(tenant.companyId, { channelCode, publishStatus, keyword });
  }

  @Put('marketing/promotion/channels/:channelCode')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  upsertChannel(
    @CurrentTenant() tenant: TenantContext,
    @Param('channelCode') channelCode: string,
    @Body(new ZodValidationPipe(UpsertPromotionChannelSchema))
    body: ReturnType<typeof UpsertPromotionChannelSchema.parse>,
  ) {
    return this.service.upsertPromotionChannel(tenant, channelCode, body);
  }

  @Post('marketing/promotion/channels/:channelCode/sync')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  syncChannel(@CurrentTenant() tenant: TenantContext, @Param('channelCode') channelCode: string) {
    return this.service.syncPromotionChannel(tenant, channelCode);
  }

  @Post('marketing/promotion/listings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createListing(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreatePromotionListingSchema))
    body: ReturnType<typeof CreatePromotionListingSchema.parse>,
  ) {
    return this.service.createPromotionListing(tenant, body);
  }

  @Post('marketing/promotion/listings/:id/audit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  auditListing(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AuditPromotionListingSchema))
    body: ReturnType<typeof AuditPromotionListingSchema.parse>,
  ) {
    return this.service.auditPromotionListing(tenant, id, body);
  }

  @Post('marketing/promotion/listings/:id/offline')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  offlineListing(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.offlinePromotionListing(tenant, id);
  }

  @Delete('marketing/promotion/listings/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deleteListing(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deletePromotionListing(tenant.companyId, id);
  }

  // ============================================================================
  // 3. 营销推广 · 58 租客直签订单
  // ============================================================================
  @Get('marketing/tenant58/orders/export')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async exportTenant58Orders(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('orderStatus') orderStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportTenant58OrdersXlsx(tenant.companyId, { orderStatus, keyword });
    const fileName = encodeURIComponent(`58租客直签订单_${new Date().toISOString().slice(0, 10)}.xlsx`);
    reply
      .header('Content-Type', EXCEL_MIME_XLSX)
      .header('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`)
      .send(buffer);
  }

  @Get('marketing/tenant58/orders')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listTenant58Orders(
    @CurrentTenant() tenant: TenantContext,
    @Query('orderStatus') orderStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.listTenant58Orders(tenant.companyId, { orderStatus, keyword });
  }

  @Post('marketing/tenant58/orders')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createTenant58Order(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateTenant58OrderSchema))
    body: ReturnType<typeof CreateTenant58OrderSchema.parse>,
  ) {
    return this.service.createTenant58Order(tenant, body);
  }

  @Patch('marketing/tenant58/orders/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updateTenant58Order(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateTenant58OrderStatusSchema))
    body: ReturnType<typeof UpdateTenant58OrderStatusSchema.parse>,
  ) {
    return this.service.updateTenant58OrderStatus(tenant, id, body);
  }

  @Delete('marketing/tenant58/orders/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deleteTenant58Order(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteTenant58Order(tenant.companyId, id);
  }

  // ============================================================================
  // 4. 营销推广 · 资金监管台账
  // ============================================================================
  @Get('marketing/supervisions/export')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async exportSupervisions(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('reportStatus') reportStatus?: string,
    @Query('cityName') cityName?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportCapitalSupervisionsXlsx(tenant.companyId, { reportStatus, cityName, keyword });
    const fileName = encodeURIComponent(`资金监管台账_${new Date().toISOString().slice(0, 10)}.xlsx`);
    reply
      .header('Content-Type', EXCEL_MIME_XLSX)
      .header('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`)
      .send(buffer);
  }

  @Get('marketing/supervisions')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listSupervisions(
    @CurrentTenant() tenant: TenantContext,
    @Query('reportStatus') reportStatus?: string,
    @Query('cityName') cityName?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.listCapitalSupervisions(tenant.companyId, { reportStatus, cityName, keyword });
  }

  @Post('marketing/supervisions')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createSupervision(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateCapitalSupervisionSchema))
    body: ReturnType<typeof CreateCapitalSupervisionSchema.parse>,
  ) {
    return this.service.createCapitalSupervision(tenant, body);
  }

  @Post('marketing/supervisions/:id/report')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  reportSupervision(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReportCapitalSupervisionSchema))
    body: ReturnType<typeof ReportCapitalSupervisionSchema.parse>,
  ) {
    return this.service.reportCapitalSupervision(tenant, id, body);
  }

  @Post('marketing/supervisions/:id/release')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  releaseSupervision(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReleaseCapitalSupervisionSchema))
    body: ReturnType<typeof ReleaseCapitalSupervisionSchema.parse>,
  ) {
    return this.service.releaseCapitalSupervision(tenant, id, body);
  }

  @Delete('marketing/supervisions/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deleteSupervision(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteCapitalSupervision(tenant.companyId, id);
  }

  // ============================================================================
  // 5. 商务中心 · 在线商城 / 充值缴费 / 应用市场
  // ============================================================================
  @Get('business/overview')
  @RequirePermission(AUTH_CODES.FINANCE_BILL_VIEW)
  getBusinessOverview(@CurrentTenant() tenant: TenantContext) {
    return this.service.getBusinessOverview(tenant.companyId);
  }

  @Post('business/orders')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  createBusinessOrder(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateBusinessOrderSchema))
    body: ReturnType<typeof CreateBusinessOrderSchema.parse>,
  ) {
    return this.service.createBusinessOrder(tenant, body);
  }

  @Post('business/orders/:id/pay')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  payBusinessOrder(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(PayBusinessOrderSchema))
    body: ReturnType<typeof PayBusinessOrderSchema.parse>,
  ) {
    return this.service.payBusinessOrder(tenant, id, body);
  }

  @Post('business/orders/:id/invoice')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  invoiceBusinessOrder(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.requestOrderInvoice(tenant, id);
  }

  @Delete('business/orders/:id')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  deleteBusinessOrder(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteBusinessOrder(tenant.companyId, id);
  }

  @Post('business/apps/:appCode/toggle')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  toggleBusinessApp(
    @CurrentTenant() tenant: TenantContext,
    @Param('appCode') appCode: string,
    @Body(new ZodValidationPipe(ToggleBusinessAppSchema))
    body: ReturnType<typeof ToggleBusinessAppSchema.parse>,
  ) {
    return this.service.toggleBusinessApp(tenant, appCode, body);
  }
}
