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
} from '@nestjs/common';
import {
  AUTH_CODES,
  BatchRoomPricingRequestSchema,
  ConfigScopeTypeSchema,
  CreateCommunityRequestSchema,
  CreateHousingRequestSchema,
  CreateRoomRequestSchema,
  GrantCouponRequestSchema,
  RefundDepositRequestSchema,
  RegisterDepositRequestSchema,
  UpdateHousingRequestSchema,
  UpdateOperationalFlagsRequestSchema,
  UpdateRoomRequestSchema,
  UpsertDeliveryAssetsRequestSchema,
  UpsertRuleRequestSchema,
  UpsertViewPreferenceRequestSchema,
} from '@mengine/contracts';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PropertyService } from './property.service';

@Controller('api/v1')
export class PropertyController {
  constructor(private readonly propertyService: PropertyService) {}

  @Get('properties/communities')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listCommunities(
    @CurrentTenant() tenant: TenantContext,
    @Query('cityId') cityId?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.propertyService.listCommunities(tenant.companyId, { cityId, keyword });
  }

  @Post('properties/communities')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createCommunity(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateCommunityRequestSchema))
    body: ReturnType<typeof CreateCommunityRequestSchema.parse>,
  ) {
    return this.propertyService.createCommunity(tenant.companyId, body);
  }

  @Get('housings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async listHousings(
    @CurrentTenant() tenant: TenantContext,
    @Query('businessType') businessType?: string,
    @Query('storeId') storeId?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.propertyService.listHousings(tenant, { businessType, storeId }, page, pageSize);
    return paginated(items, page, pageSize, total);
  }

  @Post('housings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createHousing(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateHousingRequestSchema))
    body: ReturnType<typeof CreateHousingRequestSchema.parse>,
  ) {
    return this.propertyService.createHousingWithRooms(tenant, body);
  }

  @Get('housings/:housingId')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getHousingDetail(@CurrentTenant() tenant: TenantContext, @Param('housingId', ParseUUIDPipe) housingId: string) {
    return this.propertyService.getHousingDetail(tenant, housingId);
  }

  @Patch('housings/:housingId')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updateHousing(
    @CurrentTenant() tenant: TenantContext,
    @Param('housingId', ParseUUIDPipe) housingId: string,
    @Body(new ZodValidationPipe(UpdateHousingRequestSchema))
    body: ReturnType<typeof UpdateHousingRequestSchema.parse>,
  ) {
    return this.propertyService.updateHousing(tenant, housingId, body);
  }

  @Get('rooms')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async listRooms(
    @CurrentTenant() tenant: TenantContext,
    @Query('businessType') businessType?: string,
    @Query('leaseState') leaseState?: string,
    @Query('subState') subState?: string,
    @Query('storeId') storeId?: string,
    @Query('keyword') keyword?: string,
    @Query('minPrice') minPrice?: string,
    @Query('maxPrice') maxPrice?: string,
    @Query('minVacantDays') minVacantDays?: string,
    @Query('onlyDirty') onlyDirty?: string,
    @Query('onlyFrozen') onlyFrozen?: string,
    @Query('onlyWegArrears') onlyWegArrears?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.propertyService.listRooms(
      tenant,
      { businessType, leaseState, subState, storeId, keyword, minPrice, maxPrice, minVacantDays, onlyDirty, onlyFrozen, onlyWegArrears },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Post('rooms')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createRoom(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateRoomRequestSchema)) body: ReturnType<typeof CreateRoomRequestSchema.parse>,
  ) {
    return this.propertyService.createRoom(tenant, body);
  }

  @Get('rooms/statistics')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getRoomStatistics(
    @CurrentTenant() tenant: TenantContext,
    @Query('businessType') businessType?: string,
    @Query('storeId') storeId?: string,
  ) {
    return this.propertyService.getRoomStatistics(tenant, { businessType, storeId });
  }

  @Post('rooms/batch-pricing')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  batchUpdateRoomPricing(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(BatchRoomPricingRequestSchema))
    body: ReturnType<typeof BatchRoomPricingRequestSchema.parse>,
  ) {
    return this.propertyService.batchUpdateRoomPricing(tenant, body);
  }

  @Get('rooms/:roomId')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getRoomDetail(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.propertyService.getRoomDetail(tenant, roomId);
  }

  @Patch('rooms/:roomId')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updateRoom(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(UpdateRoomRequestSchema)) body: ReturnType<typeof UpdateRoomRequestSchema.parse>,
  ) {
    return this.propertyService.updateRoom(tenant, roomId, body);
  }

  @Post('rooms/:roomId/operational-flags')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_ROOM_STATE_CHANGE)
  updateOperationalFlags(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(UpdateOperationalFlagsRequestSchema))
    body: ReturnType<typeof UpdateOperationalFlagsRequestSchema.parse>,
  ) {
    return this.propertyService.updateOperationalFlags(tenant, roomId, body);
  }

  @Post('rooms/:roomId/register-deposit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_ROOM_REGISTER_DEPOSIT)
  registerDeposit(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(RegisterDepositRequestSchema))
    body: ReturnType<typeof RegisterDepositRequestSchema.parse>,
  ) {
    return this.propertyService.registerDeposit(tenant, roomId, body);
  }

  @Post('rooms/:roomId/refund-deposit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_ROOM_REGISTER_DEPOSIT)
  refundDeposit(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(RefundDepositRequestSchema))
    body: ReturnType<typeof RefundDepositRequestSchema.parse>,
  ) {
    return this.propertyService.refundDeposit(tenant, roomId, body);
  }

  @Post('rooms/:roomId/submit-delivery-approval')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  submitDeliveryApproval(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.propertyService.submitDeliveryApproval(tenant, roomId);
  }

  @Post('rooms/:roomId/coupons')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.FINANCE_BILL_CREATE)
  grantCoupon(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(GrantCouponRequestSchema))
    body: ReturnType<typeof GrantCouponRequestSchema.parse>,
  ) {
    return this.propertyService.grantCoupon(tenant, roomId, body);
  }

  @Get('rooms/:roomId/delivery-assets')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getDeliveryAssets(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.propertyService.getDeliveryAssets(tenant.companyId, roomId);
  }

  @Put('rooms/:roomId/delivery-assets')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  upsertDeliveryAssets(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(UpsertDeliveryAssetsRequestSchema))
    body: ReturnType<typeof UpsertDeliveryAssetsRequestSchema.parse>,
  ) {
    return this.propertyService.upsertDeliveryAssets(tenant, roomId, body.items);
  }

  @Post('rooms/:roomId/soft-delete')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  softDeleteRoom(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.propertyService.softDeleteRoom(tenant, roomId);
  }

  @Post('housings/:housingId/soft-delete')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  softDeleteHousing(@CurrentTenant() tenant: TenantContext, @Param('housingId', ParseUUIDPipe) housingId: string) {
    return this.propertyService.softDeleteHousing(tenant, housingId);
  }

  @Get('recycle-bin/housings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listRecycleBinHousings(@CurrentTenant() tenant: TenantContext) {
    return this.propertyService.listRecycleBinHousings(tenant.companyId);
  }

  @Post('recycle-bin/housings/:housingId/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  restoreHousing(@CurrentTenant() tenant: TenantContext, @Param('housingId', ParseUUIDPipe) housingId: string) {
    return this.propertyService.restoreHousingFromRecycleBin(tenant, housingId);
  }

  @Delete('recycle-bin/housings/:housingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  async purgeHousing(@CurrentTenant() tenant: TenantContext, @Param('housingId', ParseUUIDPipe) housingId: string) {
    await this.propertyService.purgeHousingFromRecycleBin(tenant, housingId);
  }

  @Get('recycle-bin/rooms')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  listRecycleBinRooms(@CurrentTenant() tenant: TenantContext) {
    return this.propertyService.listRecycleBinRooms(tenant.companyId);
  }

  @Post('recycle-bin/rooms/:roomId/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  restoreRoom(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.propertyService.restoreRoomFromRecycleBin(tenant, roomId);
  }

  @Delete('recycle-bin/rooms/:roomId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  async purgeRoom(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    await this.propertyService.purgeRoomFromRecycleBin(tenant, roomId);
  }

  @Get('rules/effective')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  resolveEffectiveRules(
    @CurrentTenant() tenant: TenantContext,
    @Query('ruleDomain') ruleDomain: string,
    @Query('businessType') businessType?: string,
    @Query('storeId') storeId?: string,
    @Query('communityId') communityId?: string,
    @Query('roomId') roomId?: string,
  ) {
    return this.propertyService.resolveEffectiveRulesForScope(tenant.companyId, {
      ruleDomain: ruleDomain || 'RENTAL_DEFAULT',
      businessType,
      storeId,
      communityId,
      roomId,
    });
  }

  @Put('rules/:scopeType/:scopeId')
  @RequirePermission(AUTH_CODES.SYSTEM_RULES_MANAGE)
  upsertRule(
    @CurrentTenant() tenant: TenantContext,
    @Param('scopeType', new ZodValidationPipe(ConfigScopeTypeSchema))
    scopeType: ReturnType<typeof ConfigScopeTypeSchema.parse>,
    @Param('scopeId', ParseUUIDPipe) scopeId: string,
    @Body(new ZodValidationPipe(UpsertRuleRequestSchema)) body: ReturnType<typeof UpsertRuleRequestSchema.parse>,
  ) {
    return this.propertyService.upsertScopedRule(tenant, scopeType, scopeId, body);
  }

  @Get('views/:viewCode')
  listViews(@CurrentTenant() tenant: TenantContext, @Param('viewCode') viewCode: string) {
    return this.propertyService.listViews(tenant, viewCode);
  }

  @Post('views/:viewCode')
  createView(
    @CurrentTenant() tenant: TenantContext,
    @Param('viewCode') viewCode: string,
    @Body(new ZodValidationPipe(UpsertViewPreferenceRequestSchema))
    body: ReturnType<typeof UpsertViewPreferenceRequestSchema.parse>,
  ) {
    return this.propertyService.createView(tenant, viewCode, body);
  }

  @Put('views/:viewCode/:viewId')
  updateView(
    @CurrentTenant() tenant: TenantContext,
    @Param('viewCode') viewCode: string,
    @Param('viewId', ParseUUIDPipe) viewId: string,
    @Body(new ZodValidationPipe(UpsertViewPreferenceRequestSchema))
    body: ReturnType<typeof UpsertViewPreferenceRequestSchema.parse>,
  ) {
    return this.propertyService.updateView(tenant, viewCode, viewId, body);
  }

  @Delete('views/:viewCode/:viewId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteView(@CurrentTenant() tenant: TenantContext, @Param('viewId', ParseUUIDPipe) viewId: string) {
    await this.propertyService.deleteView(tenant, viewId);
  }
}
