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
  BatchRoomPricingRequestSchema,
  ConfigScopeTypeSchema,
  CreateCommunityRequestSchema,
  CreateHousingRequestSchema,
  CreateRoomFollowUpRequestSchema,
  CreateRoomMemoRequestSchema,
  CreateRoomRequestSchema,
  GrantCouponRequestSchema,
  ImportRoomsExcelSchema,
  RefundDepositRequestSchema,
  RegisterDepositRequestSchema,
  ReorderRoomMediaRequestSchema,
  UpdateHousingRequestSchema,
  UpdateOperationalFlagsRequestSchema,
  UpdateRoomMediaRequestSchema,
  UpdateRoomMemoRequestSchema,
  UpdateRoomRequestSchema,
  UploadRoomMediaRequestSchema,
  UpsertDeliveryAssetsRequestSchema,
  UpsertRuleRequestSchema,
  UpsertViewPreferenceRequestSchema,
} from '@mengine/contracts';
import { sendExcelReply } from '../../common/excel.util';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, Public, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PropertyService } from './property.service';
import { RoomMediaService } from './room-media.service';

@Controller('api/v1')
export class PropertyController {
  constructor(
    private readonly propertyService: PropertyService,
    private readonly roomMediaService: RoomMediaService,
  ) {}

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

  @Get('housings/:housingId/classic-bundle')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getHousingClassicBundle(@CurrentTenant() tenant: TenantContext, @Param('housingId', ParseUUIDPipe) housingId: string) {
    return this.propertyService.getHousingClassicBundle(tenant, housingId);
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

  @Get('rooms/export')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async exportRooms(
    @CurrentTenant() tenant: TenantContext,
    @Res() reply: FastifyReply,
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
    @Query('orientation') orientation?: string,
    @Query('minFloor') minFloor?: string,
    @Query('maxFloor') maxFloor?: string,
    @Query('minArea') minArea?: string,
    @Query('maxArea') maxArea?: string,
    @Query('hasPrivateBath') hasPrivateBath?: string,
    @Query('hasBalcony') hasBalcony?: string,
    @Query('hasAirConditioner') hasAirConditioner?: string,
    @Query('hasSmartLock') hasSmartLock?: string,
    @Query('hasSmartMeter') hasSmartMeter?: string,
    @Query('burnHouseOnly') burnHouseOnly?: string,
    @Query('searchField') searchField?: string,
    @Query('searchValue') searchValue?: string,
    @Query('staffRole') staffRole?: string,
    @Query('staffMemberId') staffMemberId?: string,
    @Query('decorationState') decorationState?: string,
  ) {
    const buffer = await this.propertyService.exportRoomsXlsx(tenant, {
      businessType,
      leaseState,
      subState,
      storeId,
      keyword,
      minPrice,
      maxPrice,
      minVacantDays,
      onlyDirty,
      onlyFrozen,
      onlyWegArrears,
      orientation,
      minFloor,
      maxFloor,
      minArea,
      maxArea,
      hasPrivateBath,
      hasBalcony,
      hasAirConditioner,
      hasSmartLock,
      hasSmartMeter,
      burnHouseOnly,
      searchField,
      searchValue,
      staffRole,
      staffMemberId,
      decorationState,
    });
    sendExcelReply(reply, `房源房间台账_${new Date().toISOString().slice(0, 10)}.xlsx`, buffer);
  }

  @Post('rooms/import')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  importRooms(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(ImportRoomsExcelSchema))
    body: ReturnType<typeof ImportRoomsExcelSchema.parse>,
  ) {
    return this.propertyService.importRoomsFromExcel(tenant, body.dataBase64);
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
    @Query('orientation') orientation?: string,
    @Query('minFloor') minFloor?: string,
    @Query('maxFloor') maxFloor?: string,
    @Query('minArea') minArea?: string,
    @Query('maxArea') maxArea?: string,
    @Query('minFloorPrice') minFloorPrice?: string,
    @Query('maxFloorPrice') maxFloorPrice?: string,
    @Query('hasPrivateBath') hasPrivateBath?: string,
    @Query('hasBalcony') hasBalcony?: string,
    @Query('hasAirConditioner') hasAirConditioner?: string,
    @Query('hasSmartLock') hasSmartLock?: string,
    @Query('hasSmartMeter') hasSmartMeter?: string,
    @Query('salesmanMemberId') salesmanMemberId?: string,
    @Query('butlerMemberId') butlerMemberId?: string,
    @Query('houseTag') houseTag?: string,
    @Query('burnHouseOnly') burnHouseOnly?: string,
    @Query('onlyConfiguring') onlyConfiguring?: string,
    @Query('onlyExpired') onlyExpired?: string,
    @Query('searchField') searchField?: string,
    @Query('searchValue') searchValue?: string,
    @Query('staffRole') staffRole?: string,
    @Query('staffMemberId') staffMemberId?: string,
    @Query('decorationState') decorationState?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.propertyService.listRooms(
      tenant,
      {
        businessType,
        leaseState,
        subState,
        storeId,
        keyword,
        minPrice,
        maxPrice,
        minVacantDays,
        onlyDirty,
        onlyFrozen,
        onlyWegArrears,
        orientation,
        minFloor,
        maxFloor,
        minArea,
        maxArea,
        minFloorPrice,
        maxFloorPrice,
        hasPrivateBath,
        hasBalcony,
        hasAirConditioner,
        hasSmartLock,
        hasSmartMeter,
        salesmanMemberId,
        butlerMemberId,
        houseTag,
        burnHouseOnly,
        onlyConfiguring,
        onlyExpired,
        searchField,
        searchValue,
        staffRole,
        staffMemberId,
        decorationState,
      },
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

  @Get('rooms/:roomId/profile')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getRoomProfile(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.propertyService.getRoomProfile(tenant, roomId);
  }

  @Post('rooms/:roomId/media')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  uploadRoomMedia(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(UploadRoomMediaRequestSchema))
    body: ReturnType<typeof UploadRoomMediaRequestSchema.parse>,
  ) {
    return this.roomMediaService.uploadRoomMedia(tenant, roomId, body);
  }

  @Patch('rooms/:roomId/media/reorder')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  reorderRoomMedia(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(ReorderRoomMediaRequestSchema))
    body: ReturnType<typeof ReorderRoomMediaRequestSchema.parse>,
  ) {
    return this.roomMediaService.reorderRoomMedia(tenant, roomId, body);
  }

  @Post('rooms/:roomId/media/qr-token')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createRoomQrUploadToken(@CurrentTenant() tenant: TenantContext, @Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.roomMediaService.createQrUploadToken(tenant, roomId);
  }

  @Patch('rooms/:roomId/media/:mediaId')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updateRoomMedia(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Body(new ZodValidationPipe(UpdateRoomMediaRequestSchema))
    body: ReturnType<typeof UpdateRoomMediaRequestSchema.parse>,
  ) {
    return this.roomMediaService.updateRoomMedia(tenant, roomId, mediaId, body);
  }

  @Delete('rooms/:roomId/media/:mediaId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  async deleteRoomMedia(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ) {
    await this.roomMediaService.deleteRoomMedia(tenant, roomId, mediaId);
  }

  @Public()
  @Get('media/files/:companyId/:fileToken')
  async servePublicMediaFile(
    @Param('companyId') companyId: string,
    @Param('fileToken') fileToken: string,
    @Res() reply: FastifyReply,
  ) {
    const file = await this.roomMediaService.readPublicMediaFile(companyId, fileToken);
    reply
      .header('Content-Type', file.mimeType)
      .header('Cache-Control', 'public, max-age=300')
      .header('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`)
      .send(file.buffer);
  }

  @Public()
  @Get('media/qr-session/:token')
  getQrUploadSession(@Param('token') token: string) {
    return this.roomMediaService.getQrUploadSession(token);
  }

  @Public()
  @Post('media/qr-upload/:token')
  uploadViaQrToken(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(UploadRoomMediaRequestSchema))
    body: ReturnType<typeof UploadRoomMediaRequestSchema.parse>,
  ) {
    return this.roomMediaService.uploadViaQrToken(token, body);
  }

  @Post('rooms/:roomId/follow-ups')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  createRoomFollowUp(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(CreateRoomFollowUpRequestSchema))
    body: ReturnType<typeof CreateRoomFollowUpRequestSchema.parse>,
  ) {
    return this.propertyService.createRoomFollowUp(tenant, roomId, body);
  }

  @Delete('rooms/:roomId/follow-ups/:followUpId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async deleteRoomFollowUp(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('followUpId', ParseUUIDPipe) followUpId: string,
  ) {
    await this.propertyService.deleteRoomFollowUp(tenant, roomId, followUpId);
  }

  @Post('rooms/:roomId/memos')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  createRoomMemo(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body(new ZodValidationPipe(CreateRoomMemoRequestSchema))
    body: ReturnType<typeof CreateRoomMemoRequestSchema.parse>,
  ) {
    return this.propertyService.createRoomMemo(tenant, roomId, body);
  }

  @Patch('rooms/:roomId/memos/:memoId')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  updateRoomMemo(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('memoId', ParseUUIDPipe) memoId: string,
    @Body(new ZodValidationPipe(UpdateRoomMemoRequestSchema))
    body: ReturnType<typeof UpdateRoomMemoRequestSchema.parse>,
  ) {
    return this.propertyService.updateRoomMemo(tenant, roomId, memoId, body);
  }

  @Delete('rooms/:roomId/memos/:memoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async deleteRoomMemo(
    @CurrentTenant() tenant: TenantContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('memoId', ParseUUIDPipe) memoId: string,
  ) {
    await this.propertyService.deleteRoomMemo(tenant, roomId, memoId);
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
