import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { WorkContextOptionsDto } from '@mengine/contracts';
import type { MemberScopeContext } from '@mengine/domain-rules';

export const IS_PUBLIC_KEY = 'isPublic';
export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';
export const ALLOW_MEDIA_ACCESS_QUERY_KEY = 'allowMediaAccessQuery';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const RequirePermission = (...codes: string[]) => SetMetadata(REQUIRED_PERMISSIONS_KEY, codes);
export const AllowMediaAccessQuery = () => SetMetadata(ALLOW_MEDIA_ACCESS_QUERY_KEY, true);

export interface TenantContext extends MemberScopeContext {
  userId: string;
  companyId: string;
  sessionId: string;
  cityId: string;
  positionId: string;
  displayName: string;
  phoneMasked: string;
  requestId: string;
  workContextOptions?: WorkContextOptionsDto;
  /** 策略 canSeeStoreGroupIds 中当前仍有效（未软删除且所属门店未软删除）的授权分组及其所属门店。 */
  visibleStoreGroups?: ReadonlyArray<{ storeId: string; groupId: string }>;
  /** 成员自身所属分组是否仍有效且属于成员当前所属门店。 */
  ownStoreGroupActive?: boolean;
}

export const CurrentTenant = createParamDecorator((_data: unknown, ctx: ExecutionContext): TenantContext => {
  const req = ctx.switchToHttp().getRequest<{ tenant?: TenantContext }>();
  if (!req.tenant) {
    throw new Error('TenantContext missing on request');
  }
  return req.tenant;
});
