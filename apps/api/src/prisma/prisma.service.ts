import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    // Row-locking transactions (stock changes, checkout) can queue briefly under load; the defaults
    // (2s to get a connection, 5s to finish) would turn that queueing into 500s.
    super({ transactionOptions: { maxWait: 10_000, timeout: 15_000 } });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

/** Prisma interactive-transaction client type, for helpers that run inside `prisma.$transaction`. */
export type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
