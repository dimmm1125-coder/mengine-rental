import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  createRuntimePrismaClient,
  listUserCompaniesViaRlsHelper,
  PrismaClient,
  runInTenantTx,
  TenantTxClient,
} from '@mengine/database';

@Injectable()
export class TenantPrismaService implements OnModuleInit, OnModuleDestroy {
  readonly runtime: PrismaClient;

  constructor() {
    this.runtime = createRuntimePrismaClient(process.env.DATABASE_URL);
  }

  async onModuleInit(): Promise<void> {
    await this.runtime.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.runtime.$disconnect();
  }

  async withTenant<T>(companyId: string, fn: (tx: TenantTxClient) => Promise<T>): Promise<T> {
    return runInTenantTx(this.runtime, companyId, fn);
  }

  async listUserCompanies(userId: string) {
    return listUserCompaniesViaRlsHelper(this.runtime, userId);
  }
}
