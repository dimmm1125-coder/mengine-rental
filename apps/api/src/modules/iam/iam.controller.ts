import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  AUTH_CODES,
  CreateMemberRequestSchema,
  CreateStoreGroupRequestSchema,
  CreateStoreRequestSchema,
  LoginRequestSchema,
  RefreshTokenRequestSchema,
  ResignTransferRequestSchema,
  SwitchCompanyRequestSchema,
  UpdateMemberAssignmentRequestSchema,
  UpsertPositionRequestSchema,
} from '@mengine/contracts';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, Public, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { IamService } from './iam.service';

@Controller('api/v1')
export class IamController {
  constructor(private readonly iamService: IamService) {}

  @Public()
  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  login(@Body(new ZodValidationPipe(LoginRequestSchema)) body: ReturnType<typeof LoginRequestSchema.parse>) {
    return this.iamService.login(body);
  }

  @Post('auth/switch-company')
  @HttpCode(HttpStatus.OK)
  switchCompany(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(SwitchCompanyRequestSchema)) body: ReturnType<typeof SwitchCompanyRequestSchema.parse>,
  ) {
    return this.iamService.switchCompany(tenant, body.companyId);
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(HttpStatus.OK)
  refresh(
    @Body(new ZodValidationPipe(RefreshTokenRequestSchema)) body: ReturnType<typeof RefreshTokenRequestSchema.parse>,
  ) {
    return this.iamService.refreshTokens(body.refreshToken);
  }

  @Post('auth/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@CurrentTenant() tenant: TenantContext) {
    await this.iamService.logout(tenant.sessionId);
  }

  @Get('auth/me')
  me(@CurrentTenant() tenant: TenantContext) {
    return this.iamService.getSessionProfile(tenant);
  }

  @Get('tenant/quotas')
  @RequirePermission(AUTH_CODES.MODULE_SYSTEM)
  listQuotas(@CurrentTenant() tenant: TenantContext) {
    return this.iamService.listQuotas(tenant.companyId);
  }

  @Get('tenant/feature-flags')
  listFeatureFlags(@CurrentTenant() tenant: TenantContext) {
    return this.iamService.listFeatureFlags(tenant.companyId);
  }

  @Get('org/cities')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  listCities(@CurrentTenant() tenant: TenantContext) {
    return this.iamService.listCities(tenant.companyId);
  }

  @Get('org/stores')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  async listStores(
    @CurrentTenant() tenant: TenantContext,
    @Query('cityId') cityId?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.iamService.listStores(tenant.companyId, cityId, page, pageSize);
    return paginated(items, page, pageSize, total);
  }

  @Post('org/stores')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  createStore(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateStoreRequestSchema)) body: ReturnType<typeof CreateStoreRequestSchema.parse>,
  ) {
    return this.iamService.createStore(tenant, body);
  }

  @Get('org/groups')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  listGroups(@CurrentTenant() tenant: TenantContext, @Query('storeId') storeId?: string) {
    return this.iamService.listGroups(tenant.companyId, storeId);
  }

  @Post('org/groups')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  createGroup(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateStoreGroupRequestSchema))
    body: ReturnType<typeof CreateStoreGroupRequestSchema.parse>,
  ) {
    return this.iamService.createGroup(tenant.companyId, body);
  }

  @Get('org/tree')
  getOrgTree(@CurrentTenant() tenant: TenantContext) {
    return this.iamService.getOrganizationTree(tenant.companyId);
  }

  @Get('org/members')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  async listMembers(
    @CurrentTenant() tenant: TenantContext,
    @Query('storeId') storeId?: string,
    @Query('employmentStatus') employmentStatus?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.iamService.listMembers(
      tenant.companyId,
      { storeId, employmentStatus },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Post('org/members')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  onboardMember(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateMemberRequestSchema)) body: ReturnType<typeof CreateMemberRequestSchema.parse>,
  ) {
    return this.iamService.onboardMember(tenant.companyId, body);
  }

  @Patch('org/members/:memberId')
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  updateMemberAssignment(
    @CurrentTenant() tenant: TenantContext,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body(new ZodValidationPipe(UpdateMemberAssignmentRequestSchema))
    body: ReturnType<typeof UpdateMemberAssignmentRequestSchema.parse>,
  ) {
    return this.iamService.updateMemberAssignment(tenant.companyId, memberId, body);
  }

  @Post('org/members/:memberId/resign-transfer')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.SYSTEM_ORG_MANAGE)
  resignAndTransfer(
    @CurrentTenant() tenant: TenantContext,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body(new ZodValidationPipe(ResignTransferRequestSchema))
    body: ReturnType<typeof ResignTransferRequestSchema.parse>,
  ) {
    return this.iamService.resignAndTransfer(tenant, memberId, body);
  }

  @Get('rbac/positions')
  @RequirePermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)
  listPositions(@CurrentTenant() tenant: TenantContext) {
    return this.iamService.listPositions(tenant.companyId);
  }

  @Post('rbac/positions')
  @RequirePermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)
  createPosition(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(UpsertPositionRequestSchema))
    body: ReturnType<typeof UpsertPositionRequestSchema.parse>,
  ) {
    return this.iamService.upsertPosition(tenant, null, body);
  }

  @Get('rbac/positions/:positionId')
  @RequirePermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)
  getPositionDetail(@CurrentTenant() tenant: TenantContext, @Param('positionId', ParseUUIDPipe) positionId: string) {
    return this.iamService.getPositionDetail(tenant.companyId, positionId);
  }

  @Put('rbac/positions/:positionId')
  @RequirePermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)
  updatePosition(
    @CurrentTenant() tenant: TenantContext,
    @Param('positionId', ParseUUIDPipe) positionId: string,
    @Body(new ZodValidationPipe(UpsertPositionRequestSchema))
    body: ReturnType<typeof UpsertPositionRequestSchema.parse>,
  ) {
    return this.iamService.upsertPosition(tenant, positionId, body);
  }

  @Get('rbac/permission-catalog')
  @RequirePermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)
  getPermissionCatalog() {
    return this.iamService.getPermissionCatalog();
  }
}
