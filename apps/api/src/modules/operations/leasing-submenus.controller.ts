import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  AUTH_CODES,
  AuditDecorateReportSchema,
  CreateAssetSchema,
  CreateDecorateReportSchema,
  CreateGoodsWorkOrderSchema,
  CreateSupplierSchema,
  CreateSupplierWorkerSchema,
  ERROR_CODES,
  ImportAssetsSchema,
  UpdateAssetSchema,
  UpdateDecorateReportSchema,
  UpdateGoodsWorkOrderSchema,
  UpdateSupplierSchema,
  UpdateSupplierWorkerSchema,
} from '@mengine/contracts';
import { sendExcelReply } from '../../common/excel.util';
import { DomainHttpException, paginated } from '../../common/http-envelope';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ParseOptionalUuidPipe, ZodValidationPipe } from '../../common/zod-validation.pipe';
import { LeasingSubmenusService } from './leasing-submenus.service';

function parsePositiveIntQuery(raw: string | undefined, defaultValue: number, fieldName: string): number {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, `${fieldName} 必须为正整数`);
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, `${fieldName} 必须为正整数`);
  }
  return parsed;
}

@Controller('api/v1')
export class LeasingSubmenusController {
  constructor(private readonly service: LeasingSubmenusService) {}

  // ============================================================================
  // 1. 装修报表 (/api/v1/decorate-reports)
  // ============================================================================

  @Get('decorate-reports/summary')
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_VIEW)
  getDecorateReportSummary(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('businessType') businessType?: string,
  ) {
    return this.service.getDecorateReportSummary(tenant, { storeId, businessType });
  }

  @Get('decorate-reports/export')
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_VIEW)
  async exportDecorateReports(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('housingId', new ParseOptionalUuidPipe('housingId')) housingId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
    @Query('businessType') businessType?: string,
    @Query('decorateStatus') decorateStatus?: string,
    @Query('auditStatus') auditStatus?: string,
    @Query('ledgerStatus') ledgerStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportDecorateReportsXlsx(tenant, {
      storeId,
      housingId,
      roomId,
      businessType,
      decorateStatus,
      auditStatus,
      ledgerStatus,
      keyword,
    });
    sendExcelReply(reply, `装修报表台账_${new Date().toISOString().slice(0, 10)}.xlsx`, buffer);
  }

  @Get('decorate-reports')
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_VIEW)
  async listDecorateReports(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('housingId', new ParseOptionalUuidPipe('housingId')) housingId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
    @Query('businessType') businessType?: string,
    @Query('decorateStatus') decorateStatus?: string,
    @Query('auditStatus') auditStatus?: string,
    @Query('ledgerStatus') ledgerStatus?: string,
    @Query('keyword') keyword?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = parsePositiveIntQuery(pageStr, 1, 'page');
    const pageSize = Math.min(100, parsePositiveIntQuery(pageSizeStr, 20, 'pageSize'));
    const { items, total } = await this.service.listDecorateReports(
      tenant,
      { storeId, housingId, roomId, businessType, decorateStatus, auditStatus, ledgerStatus, keyword },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Get('decorate-reports/:id')
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_VIEW)
  getDecorateReport(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getDecorateReportDetail(tenant, id);
  }

  @Post('decorate-reports')
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_OPERATE)
  createDecorateReport(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateDecorateReportSchema))
    body: ReturnType<typeof CreateDecorateReportSchema.parse>,
  ) {
    return this.service.createDecorateReport(tenant, body);
  }

  @Patch('decorate-reports/:id')
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_OPERATE)
  updateDecorateReport(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateDecorateReportSchema))
    body: ReturnType<typeof UpdateDecorateReportSchema.parse>,
  ) {
    return this.service.updateDecorateReport(tenant, id, body);
  }

  @Post('decorate-reports/:id/audit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_AUDIT)
  auditDecorateReport(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AuditDecorateReportSchema))
    body: ReturnType<typeof AuditDecorateReportSchema.parse>,
  ) {
    return this.service.auditDecorateReport(tenant, id, body);
  }

  @Delete('decorate-reports/:id')
  @RequirePermission(AUTH_CODES.DECORATE_REPORT_OPERATE)
  deleteDecorateReport(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteDecorateReport(tenant, id);
  }

  // ============================================================================
  // 2. 供应商与工人 (/api/v1/suppliers)
  // ============================================================================

  @Get('suppliers')
  @RequirePermission(AUTH_CODES.SUPPLIER_VIEW)
  async listSuppliers(
    @CurrentTenant() tenant: TenantContext,
    @Query('supplierType') supplierType?: string,
    @Query('isEnabled') isEnabledStr?: string,
    @Query('keyword') keyword?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = parsePositiveIntQuery(pageStr, 1, 'page');
    const pageSize = Math.min(100, parsePositiveIntQuery(pageSizeStr, 20, 'pageSize'));
    const isEnabled = isEnabledStr === 'true' ? true : isEnabledStr === 'false' ? false : undefined;
    const { items, total } = await this.service.listSuppliers(
      tenant.companyId,
      { supplierType, isEnabled, keyword },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Get('suppliers/:id')
  @RequirePermission(AUTH_CODES.SUPPLIER_VIEW)
  getSupplier(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getSupplierDetail(tenant.companyId, id);
  }

  @Post('suppliers')
  @RequirePermission(AUTH_CODES.SUPPLIER_ADD)
  createSupplier(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateSupplierSchema))
    body: ReturnType<typeof CreateSupplierSchema.parse>,
  ) {
    return this.service.createSupplier(tenant, body);
  }

  @Put('suppliers/:id')
  @RequirePermission(AUTH_CODES.SUPPLIER_EDIT)
  putSupplier(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateSupplierSchema))
    body: ReturnType<typeof UpdateSupplierSchema.parse>,
  ) {
    return this.service.updateSupplier(tenant, id, body);
  }

  @Patch('suppliers/:id')
  @RequirePermission(AUTH_CODES.SUPPLIER_EDIT)
  patchSupplier(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateSupplierSchema))
    body: ReturnType<typeof UpdateSupplierSchema.parse>,
  ) {
    return this.service.updateSupplier(tenant, id, body);
  }

  @Delete('suppliers/:id')
  @RequirePermission(AUTH_CODES.SUPPLIER_ENABLE)
  deleteSupplier(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteSupplier(tenant, id);
  }

  @Get('suppliers/:supplierId/workers')
  @RequirePermission(AUTH_CODES.SUPPLIER_VIEW)
  listSupplierWorkers(
    @CurrentTenant() tenant: TenantContext,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
  ) {
    return this.service.listSupplierWorkers(tenant.companyId, supplierId);
  }

  @Post('suppliers/:supplierId/workers')
  @RequirePermission(AUTH_CODES.SUPPLIER_ADD)
  createSupplierWorker(
    @CurrentTenant() tenant: TenantContext,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
    @Body(new ZodValidationPipe(CreateSupplierWorkerSchema))
    body: ReturnType<typeof CreateSupplierWorkerSchema.parse>,
  ) {
    return this.service.createSupplierWorker(tenant, supplierId, body);
  }

  @Put('suppliers/:supplierId/workers/:workerId')
  @RequirePermission(AUTH_CODES.SUPPLIER_EDIT)
  putSupplierWorker(
    @CurrentTenant() tenant: TenantContext,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
    @Param('workerId', ParseUUIDPipe) workerId: string,
    @Body(new ZodValidationPipe(UpdateSupplierWorkerSchema))
    body: ReturnType<typeof UpdateSupplierWorkerSchema.parse>,
  ) {
    return this.service.updateSupplierWorker(tenant, supplierId, workerId, body);
  }

  @Patch('suppliers/:supplierId/workers/:workerId')
  @RequirePermission(AUTH_CODES.SUPPLIER_EDIT)
  patchSupplierWorker(
    @CurrentTenant() tenant: TenantContext,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
    @Param('workerId', ParseUUIDPipe) workerId: string,
    @Body(new ZodValidationPipe(UpdateSupplierWorkerSchema))
    body: ReturnType<typeof UpdateSupplierWorkerSchema.parse>,
  ) {
    return this.service.updateSupplierWorker(tenant, supplierId, workerId, body);
  }

  @Delete('suppliers/:supplierId/workers/:workerId')
  @RequirePermission(AUTH_CODES.SUPPLIER_ENABLE)
  deleteSupplierWorker(
    @CurrentTenant() tenant: TenantContext,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
    @Param('workerId', ParseUUIDPipe) workerId: string,
  ) {
    return this.service.deleteSupplierWorker(tenant, supplierId, workerId);
  }

  // ============================================================================
  // 3. 资产管理 (/api/v1/assets)
  // ============================================================================

  @Get('assets/summary')
  @RequirePermission(AUTH_CODES.ASSET_VIEW)
  getAssetSummary(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
  ) {
    return this.service.getAssetSummary(tenant, { storeId, roomId });
  }

  @Get('assets/export')
  @RequirePermission(AUTH_CODES.ASSET_EXPORT)
  async exportAssets(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('housingId', new ParseOptionalUuidPipe('housingId')) housingId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
    @Query('categoryCode') categoryCode?: string,
    @Query('assetStatus') assetStatus?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportAssetsXlsx(tenant, {
      storeId,
      housingId,
      roomId,
      categoryCode,
      assetStatus,
      keyword,
    });
    sendExcelReply(reply, `房间资产台账_${new Date().toISOString().slice(0, 10)}.xlsx`, buffer);
  }

  @Post('assets/import')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.ASSET_IMPORT)
  importAssets(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(ImportAssetsSchema))
    body: ReturnType<typeof ImportAssetsSchema.parse>,
  ) {
    return this.service.importAssets(tenant, body.items);
  }

  @Get('assets')
  @RequirePermission(AUTH_CODES.ASSET_VIEW)
  async listAssets(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('housingId', new ParseOptionalUuidPipe('housingId')) housingId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
    @Query('categoryCode') categoryCode?: string,
    @Query('assetStatus') assetStatus?: string,
    @Query('keyword') keyword?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = parsePositiveIntQuery(pageStr, 1, 'page');
    const pageSize = Math.min(100, parsePositiveIntQuery(pageSizeStr, 20, 'pageSize'));
    const { items, total } = await this.service.listAssets(
      tenant,
      { storeId, housingId, roomId, categoryCode, assetStatus, keyword },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Get('assets/:id')
  @RequirePermission(AUTH_CODES.ASSET_VIEW)
  getAsset(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getAssetDetail(tenant, id);
  }

  @Post('assets')
  @RequirePermission(AUTH_CODES.ASSET_IMPORT)
  createAsset(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateAssetSchema))
    body: ReturnType<typeof CreateAssetSchema.parse>,
  ) {
    return this.service.createAsset(tenant, body);
  }

  @Patch('assets/:id')
  @RequirePermission(AUTH_CODES.ASSET_IMPORT)
  patchAsset(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateAssetSchema))
    body: ReturnType<typeof UpdateAssetSchema.parse>,
  ) {
    return this.service.updateAsset(tenant, id, body);
  }

  @Put('assets/:id')
  @RequirePermission(AUTH_CODES.ASSET_IMPORT)
  putAsset(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateAssetSchema))
    body: ReturnType<typeof UpdateAssetSchema.parse>,
  ) {
    return this.service.updateAsset(tenant, id, body);
  }

  @Delete('assets/:id')
  @RequirePermission(AUTH_CODES.ASSET_DELETE)
  deleteAsset(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteAsset(tenant, id);
  }

  // ============================================================================
  // 4. 集中物品工单报表 (/api/v1/goods-work-orders)
  // ============================================================================

  @Get('goods-work-orders/statistics')
  @RequirePermission(AUTH_CODES.GOODS_WORK_ORDER_VIEW)
  getGoodsWorkOrderStatistics(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('housingId', new ParseOptionalUuidPipe('housingId')) housingId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
  ) {
    return this.service.getGoodsWorkOrderStatistics(tenant, { storeId, housingId, roomId });
  }

  @Get('goods-work-orders/export')
  @RequirePermission(AUTH_CODES.GOODS_WORK_ORDER_EXPORT)
  async exportGoodsWorkOrders(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('housingId', new ParseOptionalUuidPipe('housingId')) housingId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
    @Query('operationType') operationType?: string,
    @Query('orderStatus') orderStatus?: string,
    @Query('channelSource') channelSource?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buffer = await this.service.exportGoodsWorkOrdersXlsx(tenant, {
      storeId,
      housingId,
      roomId,
      operationType,
      orderStatus,
      channelSource,
      keyword,
    });
    sendExcelReply(reply, `集中物品工单报表_${new Date().toISOString().slice(0, 10)}.xlsx`, buffer);
  }

  @Get('goods-work-orders')
  @RequirePermission(AUTH_CODES.GOODS_WORK_ORDER_VIEW)
  async listGoodsWorkOrders(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId', new ParseOptionalUuidPipe('storeId')) storeId?: string,
    @Query('housingId', new ParseOptionalUuidPipe('housingId')) housingId?: string,
    @Query('roomId', new ParseOptionalUuidPipe('roomId')) roomId?: string,
    @Query('operationType') operationType?: string,
    @Query('orderStatus') orderStatus?: string,
    @Query('channelSource') channelSource?: string,
    @Query('keyword') keyword?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = parsePositiveIntQuery(pageStr, 1, 'page');
    const pageSize = Math.min(100, parsePositiveIntQuery(pageSizeStr, 20, 'pageSize'));
    const { items, total } = await this.service.listGoodsWorkOrders(
      tenant,
      { storeId, housingId, roomId, operationType, orderStatus, channelSource, keyword },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Get('goods-work-orders/:id')
  @RequirePermission(AUTH_CODES.GOODS_WORK_ORDER_VIEW)
  getGoodsWorkOrder(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getGoodsWorkOrderDetail(tenant, id);
  }

  @Post('goods-work-orders')
  @RequirePermission(AUTH_CODES.GOODS_WORK_ORDER_OPERATE)
  createGoodsWorkOrder(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateGoodsWorkOrderSchema))
    body: ReturnType<typeof CreateGoodsWorkOrderSchema.parse>,
  ) {
    return this.service.createGoodsWorkOrder(tenant, body);
  }

  @Patch('goods-work-orders/:id')
  @RequirePermission(AUTH_CODES.GOODS_WORK_ORDER_OPERATE)
  updateGoodsWorkOrder(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateGoodsWorkOrderSchema))
    body: ReturnType<typeof UpdateGoodsWorkOrderSchema.parse>,
  ) {
    return this.service.updateGoodsWorkOrder(tenant, id, body);
  }

  @Delete('goods-work-orders/:id')
  @RequirePermission(AUTH_CODES.GOODS_WORK_ORDER_OPERATE)
  deleteGoodsWorkOrder(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteGoodsWorkOrder(tenant, id);
  }
}
