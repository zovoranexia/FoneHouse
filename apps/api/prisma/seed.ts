/**
 * FoneHaus database seed.   Run with:  pnpm db:seed
 *
 * Core (always):   RBAC roles + permissions, SUPER_ADMIN account, payment methods, store settings,
 *                  Timor-Leste shipping zones.
 * Sample data:     the FoneHaus starter catalog (see seed/catalog.ts), hero slides and an announcement,
 *                  in en / tet / pt / id. Controlled by SEED_SAMPLE_DATA (default true).
 *
 * The seed is idempotent and never overwrites data edited in the admin (see each module's header).
 */
import { PrismaClient } from '@prisma/client';
import { seedCatalog } from './seed/catalog';
import { seedContent } from './seed/content';
import { assertEnumParity } from './seed/enum-parity';
import { seedPaymentMethods } from './seed/payments';
import { seedRbac } from './seed/rbac';
import { seedSettings, seedShippingZones } from './seed/settings';
import { seedDemoUsers, seedSuperAdmin, type SeededCredential } from './seed/users';

const prisma = new PrismaClient();

const step = (title: string) => console.log(`\n▸ ${title}`);

async function main() {
  const withSampleData = (process.env.SEED_SAMPLE_DATA ?? 'true') !== 'false';
  const env = process.env.NODE_ENV ?? 'development';
  console.log(`Seeding FoneHaus database (NODE_ENV=${env}, sample data: ${withSampleData ? 'on' : 'off'})`);

  assertEnumParity();

  step('RBAC roles & permissions');
  const roleIds = await seedRbac(prisma);

  step('Accounts');
  const credentials: SeededCredential[] = [await seedSuperAdmin(prisma, roleIds), ...(await seedDemoUsers(prisma, roleIds))];
  console.log(`  ${credentials.length} account(s) ensured`);

  step('Payment methods');
  await seedPaymentMethods(prisma);

  step('Store settings & shipping zones');
  await seedSettings(prisma);
  await seedShippingZones(prisma);

  if (withSampleData) {
    step('Sample catalog');
    const productIds = await seedCatalog(prisma);

    step('Sample content (hero slides, announcement)');
    await seedContent(prisma, productIds);
  }

  const fresh = credentials.filter((c) => c.generatedPassword);
  if (fresh.length > 0) {
    console.log('\n──────────────── Credentials (shown once — store them now) ────────────────');
    for (const c of fresh) console.log(`  ${c.role.padEnd(16)} ${c.email.padEnd(28)} ${c.generatedPassword}`);
    console.log('────────────────────────────────────────────────────────────────────────────');
  }
  console.log('\n✔ Seed complete');
}

main()
  .catch((error) => {
    console.error('\n✖ Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
