import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  AUTH_CODES,
  ConvertReserveHousingRequestSchema,
  CreateReserveCustomerRequestSchema,
  CreateReserveHousingRequestSchema,
  UpdateReserveCustomerRequestSchema,
  UpdateReserveHousingRequestSchema,
  UpsertCrmProtectRuleSchema,
} from '@mengine/contracts';
import { paginated } from '../../common/http-envelope';
import { CurrentTenant, RequirePermission, type TenantContext } from '../../common/tenant.context';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CrmService } from './crm.service';

@Controller('api/v1/crm')
export class CrmController {
  constructor(private readonly crmService: CrmService) {}

  @Get('reserve-housings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async listReserveHousings(
    @CurrentTenant() tenant: TenantContext,
    @Query('plateType') plateType?: string,
    @Query('auditStatus') auditStatus?: string,
    @Query('businessType') businessType?: string,
    @Query('storeId') storeId?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const { items, total } = await this.crmService.listReserveHousings(
      tenant.companyId,
      { plateType, auditStatus, businessType, storeId },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Post('reserve-housings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  createReserveHousing(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateReserveHousingRequestSchema))
    body: ReturnType<typeof CreateReserveHousingRequestSchema.parse>,
  ) {
    return this.crmService.createReserveHousing(tenant, body);
  }

  @Patch('reserve-housings/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  updateReserveHousing(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateReserveHousingRequestSchema))
    body: ReturnType<typeof UpdateReserveHousingRequestSchema.parse>,
  ) {
    return this.crmService.updateReserveHousing(tenant, id, body);
  }

  @Delete('reserve-housings/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  async deleteReserveHousing(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.crmService.deleteReserveHousing(tenant.companyId, id);
  }

  @Post('reserve-housings/:id/submit-approval')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  submitApproval(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.crmService.submitReserveHousingApproval(tenant, id);
  }

  @Post('reserve-housings/:id/convert')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  convertReserveHousing(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ConvertReserveHousingRequestSchema))
    body: ReturnType<typeof ConvertReserveHousingRequestSchema.parse>,
  ) {
    return this.crmService.convertReserveHousing(tenant, id, body);
  }

  @Get('reserve-customers')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async listReserveCustomers(
    @CurrentTenant() tenant: TenantContext,
    @Query('publicOrPrivate') publicOrPrivateStr?: string,
    @Query('clientState') clientState?: string,
    @Query('urgencyLevel') urgencyLevel?: string,
    @Query('demandTypeCode') demandTypeCode?: string,
    @Query('onlyMine') onlyMine?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ) {
    const page = Math.max(1, Number(pageStr || 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr || 20)));
    const publicOrPrivate = publicOrPrivateStr ? Number(publicOrPrivateStr) : undefined;
    const { items, total } = await this.crmService.listReserveCustomers(
      tenant.companyId,
      {
        publicOrPrivate,
        clientState,
        urgencyLevel,
        demandTypeCode,
        salesmanMemberId: onlyMine === 'true' ? tenant.memberId : undefined,
      },
      page,
      pageSize,
    );
    return paginated(items, page, pageSize, total);
  }

  @Get('rankings')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getRankings(@CurrentTenant() tenant: TenantContext) {
    return this.crmService.getCrmRankings(tenant.companyId);
  }

  @Get('protect-rules')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  getProtectRules(@CurrentTenant() tenant: TenantContext) {
    return this.crmService.getProtectRuleConfig(tenant.companyId);
  }

  @Put('protect-rules')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_WRITE)
  upsertProtectRules(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(UpsertCrmProtectRuleSchema))
    body: ReturnType<typeof UpsertCrmProtectRuleSchema.parse>,
  ) {
    return this.crmService.upsertProtectRuleConfig(tenant, body);
  }

  @Post('reserve-customers')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  createReserveCustomer(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(CreateReserveCustomerRequestSchema))
    body: ReturnType<typeof CreateReserveCustomerRequestSchema.parse>,
  ) {
    return this.crmService.createReserveCustomer(tenant, body);
  }

  @Patch('reserve-customers/:id')
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  updateReserveCustomer(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateReserveCustomerRequestSchema))
    body: ReturnType<typeof UpdateReserveCustomerRequestSchema.parse>,
  ) {
    return this.crmService.updateReserveCustomer(tenant, id, body);
  }

  @Delete('reserve-customers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(AUTH_CODES.LEASE_HOUSING_VIEW)
  async deleteReserveCustomer(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.crmService.deleteReserveCustomer(tenant.companyId, id);
  }
}
