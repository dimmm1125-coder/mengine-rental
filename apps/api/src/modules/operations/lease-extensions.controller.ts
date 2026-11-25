import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  AUTH_CODES,
  BatchVerifyPropertiesSchema,
  CompletePatrolTaskSchema,
  CreateHotelOrderSchema,
  CreatePatrolTaskSchema,
  FilePropertyVerifySchema,
  GeneratePatrolTasksSchema,
  TransitionHotelOrderSchema,
  UpsertPatrolRuleSchema,
} from '@mengine/contracts';
import { sendExcelReply } from '../../common/excel.util';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { QftLeaseExtensionsService } from './qft-lease-extensions.service';

@Controller('api/v1')
export class LeaseExtensionsController {
  constructor(private readonly service: QftLeaseExtensionsService) {}

  // ============================================================================
  // 1. 巡房管理
  // ============================================================================
  @Get('patrol/overview')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getPatrolOverview(
    @CurrentTenant() tenant: TenantContext,
    @Query('status') status?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.listPatrolOverview(tenant.companyId, { status, keyword });
  }

  @Get('patrol/tasks/export')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async exportPatrolTasks(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('status') status?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportPatrolTasksXlsx(tenant.companyId, { status, keyword });
    sendExcelReply(reply, `巡房任务台账_${new Date().toISOString().slice(0, 10)}.xlsx`, buffer);
  }

  @Post('patrol/rules')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createPatrolRule(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(UpsertPatrolRuleSchema))
    body: ReturnType<typeof UpsertPatrolRuleSchema.parse>,
  ) {
    return this.service.upsertPatrolRule(tenant, null, body);
  }

  @Patch('patrol/rules/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updatePatrolRule(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpsertPatrolRuleSchema))
    body: ReturnType<typeof UpsertPatrolRuleSchema.parse>,
  ) {
    return this.service.upsertPatrolRule(tenant, id, body);
  }

  @Delete('patrol/rules/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deletePatrolRule(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deletePatrolRule(tenant.companyId, id);
  }

  @Post('patrol/rules/:id/generate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  generatePatrolTasks(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(GeneratePatrolTasksSchema))
    body: ReturnType<typeof GeneratePatrolTasksSchema.parse>,
  ) {
    return this.service.generatePatrolTasksFromRule(tenant, id, body);
  }

  @Post('patrol/tasks')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createPatrolTask(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreatePatrolTaskSchema))
    body: ReturnType<typeof CreatePatrolTaskSchema.parse>,
  ) {
    return this.service.createPatrolTask(tenant, body);
  }

  @Post('patrol/tasks/:id/complete')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  completePatrolTask(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(CompletePatrolTaskSchema))
    body: ReturnType<typeof CompletePatrolTaskSchema.parse>,
  ) {
    return this.service.completePatrolTask(tenant, id, body);
  }

  @Post('patrol/tasks/:id/convert-repair')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE)
  convertPatrolTaskToRepair(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.convertPatrolTaskToRepair(tenant, id);
  }

  @Delete('patrol/tasks/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deletePatrolTask(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deletePatrolTask(tenant.companyId, id);
  }

  // ============================================================================
  // 2. 批量核验 & 网签备案
  // ============================================================================
  @Get('property-verify/overview')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listPropertyVerify(
    @CurrentTenant() tenant: TenantContext,
    @Query('verifyStatus') verifyStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.listPropertyVerifyOverview(tenant.companyId, { verifyStatus, keyword });
  }

  @Get('property-verify/export')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async exportPropertyVerify(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('verifyStatus') verifyStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportPropertyVerifyXlsx(tenant.companyId, { verifyStatus, keyword });
    sendExcelReply(reply, `房源核验与网签备案_${new Date().toISOString().slice(0, 10)}.xlsx`, buffer);
  }

  @Post('property-verify/batch')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  batchVerifyProperties(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(BatchVerifyPropertiesSchema))
    body: ReturnType<typeof BatchVerifyPropertiesSchema.parse>,
  ) {
    return this.service.batchVerifyProperties(tenant, body);
  }

  @Post('property-verify/:id/filing')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  filePropertyVerify(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(FilePropertyVerifySchema))
    body: ReturnType<typeof FilePropertyVerifySchema.parse>,
  ) {
    return this.service.filePropertyVerify(tenant, id, body);
  }

  @Delete('property-verify/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deletePropertyVerify(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deletePropertyVerify(tenant.companyId, id);
  }

  // ============================================================================
  // 3. 酒店订单 / 日租短租
  // ============================================================================
  @Get('hotel-orders/export')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async exportHotelOrders(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('orderStatus') orderStatus?: string,
    @Query('channelSource') channelSource?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportHotelOrdersXlsx(tenant.companyId, { orderStatus, channelSource, keyword });
    sendExcelReply(reply, `日租酒店订单_${new Date().toISOString().slice(0, 10)}.xlsx`, buffer);
  }

  @Get('hotel-orders')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listHotelOrders(
    @CurrentTenant() tenant: TenantContext,
    @Query('orderStatus') orderStatus?: string,
    @Query('channelSource') channelSource?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.listHotelOrders(tenant.companyId, { orderStatus, channelSource, keyword });
  }

  @Post('hotel-orders')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createHotelOrder(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateHotelOrderSchema))
    body: ReturnType<typeof CreateHotelOrderSchema.parse>,
  ) {
    return this.service.createHotelOrder(tenant, body);
  }

  @Post('hotel-orders/:id/transition')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  transitionHotelOrder(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(TransitionHotelOrderSchema))
    body: ReturnType<typeof TransitionHotelOrderSchema.parse>,
  ) {
    return this.service.transitionHotelOrder(tenant, id, body);
  }

  @Delete('hotel-orders/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  deleteHotelOrder(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteHotelOrder(tenant.companyId, id);
  }
}
