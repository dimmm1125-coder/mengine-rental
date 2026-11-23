import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  AUTH_CODES,
  BatchBindSmartDevicesRequestSchema,
  CreateIotVendorAccountRequestSchema,
  CreateMeterRecordRequestSchema,
  CreateSmartDeviceRequestSchema,
  DispatchIotCommandRequestSchema,
  IssueLockPasswordRequestSchema,
  RunIotEnforcementRequestSchema,
  UpdateSmartDeviceRequestSchema,
  UpsertUtilityRuleRequestSchema,
} from '@mengine/contracts';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, Public, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { IotService } from './iot.service';

@Controller('api/v1/iot')
export class IotController {
  constructor(private readonly iotService: IotService) {}

  @Get('brands')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  listBrands() {
    return this.iotService.listBrands();
  }

  @Get('vendor-accounts')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  listVendorAccounts(@CurrentTenant() tenant: TenantContext) {
    return this.iotService.listVendorAccounts(tenant.companyId);
  }

  @Post('vendor-accounts')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  createVendorAccount(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateIotVendorAccountRequestSchema))
    body: ReturnType<typeof CreateIotVendorAccountRequestSchema.parse>,
  ) {
    return this.iotService.createVendorAccount(tenant.companyId, body);
  }

  @Get('devices/summary')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  getDeviceSummary(@CurrentTenant() tenant: TenantContext, @Query('deviceType') deviceType?: string) {
    return this.iotService.getDeviceSummary(tenant.companyId, deviceType);
  }

  @Get('devices')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  async listDevices(
    @CurrentTenant() tenant: TenantContext,
    @Query('deviceType') deviceType?: string,
    @Query('abnormalOnly') abnormalOnlyStr?: string,
    @Query('brandNo') brandNo?: string,
    @Query('storeId') storeId?: string,
    @Query('keyword') keyword?: string,
    @Query('relayState') relayStateStr?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 30)));
    const relayState = relayStateStr === '0' || relayStateStr === '1' ? Number(relayStateStr) : undefined;
    const { items, total } = await this.iotService.listDevices(
      tenant.companyId,
      { deviceType, abnormalOnly: abnormalOnlyStr === 'true', brandNo, storeId, keyword, relayState },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Post('devices/batch-bind')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  batchBindDevices(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(BatchBindSmartDevicesRequestSchema))
    body: ReturnType<typeof BatchBindSmartDevicesRequestSchema.parse>,
  ) {
    return this.iotService.batchBindDevices(tenant, body);
  }

  @Post('devices')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  createDevice(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateSmartDeviceRequestSchema))
    body: ReturnType<typeof CreateSmartDeviceRequestSchema.parse>,
  ) {
    return this.iotService.createDevice(tenant, body);
  }

  @Patch('devices/:deviceId')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  updateDevice(
    @CurrentTenant() tenant: TenantContext,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body(new ZodValidationPipe(UpdateSmartDeviceRequestSchema))
    body: ReturnType<typeof UpdateSmartDeviceRequestSchema.parse>,
  ) {
    return this.iotService.updateDevice(tenant, deviceId, body);
  }

  @Get('devices/:deviceId/records')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  listMeterRecords(@CurrentTenant() tenant: TenantContext, @Param('deviceId', ParseUUIDPipe) deviceId: string) {
    return this.iotService.listMeterRecords(tenant.companyId, deviceId);
  }

  @Post('devices/:deviceId/records')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  createMeterRecord(
    @CurrentTenant() tenant: TenantContext,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body(new ZodValidationPipe(CreateMeterRecordRequestSchema))
    body: ReturnType<typeof CreateMeterRecordRequestSchema.parse>,
  ) {
    return this.iotService.createMeterRecord(tenant, deviceId, body);
  }

  @Post('devices/:deviceId/commands')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  dispatchCommand(
    @CurrentTenant() tenant: TenantContext,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body(new ZodValidationPipe(DispatchIotCommandRequestSchema))
    body: ReturnType<typeof DispatchIotCommandRequestSchema.parse>,
  ) {
    return this.iotService.dispatchCommand(tenant, deviceId, body);
  }

  @Get('devices/:deviceId/passwords')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  listLockPasswords(@CurrentTenant() tenant: TenantContext, @Param('deviceId', ParseUUIDPipe) deviceId: string) {
    return this.iotService.listLockPasswords(tenant.companyId, deviceId);
  }

  @Post('devices/:deviceId/passwords')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  issueLockPassword(
    @CurrentTenant() tenant: TenantContext,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body(new ZodValidationPipe(IssueLockPasswordRequestSchema))
    body: ReturnType<typeof IssueLockPasswordRequestSchema.parse>,
  ) {
    return this.iotService.issueLockPassword(tenant, deviceId, body);
  }

  @Post('passwords/:passwordId/toggle-freeze')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  togglePasswordFreeze(@CurrentTenant() tenant: TenantContext, @Param('passwordId', ParseUUIDPipe) passwordId: string) {
    return this.iotService.toggleLockPasswordFreeze(tenant.companyId, passwordId);
  }

  @Get('utility-rules')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  listUtilityRules(@CurrentTenant() tenant: TenantContext) {
    return this.iotService.listUtilityRules(tenant.companyId);
  }

  @Put('utility-rules')
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  upsertUtilityRule(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(UpsertUtilityRuleRequestSchema))
    body: ReturnType<typeof UpsertUtilityRuleRequestSchema.parse>,
  ) {
    return this.iotService.upsertUtilityRule(tenant.companyId, body);
  }

  @Post('utility-rules/enforce')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  enforceUtilityRules(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(RunIotEnforcementRequestSchema))
    body: ReturnType<typeof RunIotEnforcementRequestSchema.parse>,
  ) {
    return this.iotService.enforceUtilityRules(tenant, body);
  }

  @Delete('devices/:deviceId')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.IOT_DEVICE_MANAGE)
  unbindDevice(@CurrentTenant() tenant: TenantContext, @Param('deviceId', ParseUUIDPipe) deviceId: string) {
    return this.iotService.unbindDevice(tenant.companyId, deviceId);
  }

  @Public()
  @Post('webhooks/:brandNo')
  @HttpCode(HttpStatus.OK)
  receiveWebhook(@Param('brandNo') brandNo: string) {
    return this.iotService.receiveWebhook(brandNo);
  }
}
