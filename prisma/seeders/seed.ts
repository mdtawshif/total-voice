import { PrismaClient, Prisma, PackageStatus, CyclePeriod } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function seedData() {
  try {
    // 1. Seed Roles
    const [superAdminRole, adminRole, managerRole] = await Promise.all([
      prisma.role.upsert({
        where: { name: 'Super_Admin' },
        update: {},
        create: {
          name: 'Super_Admin',
          status: 'ACTIVE',
        },
      }),
      prisma.role.upsert({
        where: { name: 'Administrator' },
        update: {},
        create: {
          name: 'Administrator',
          status: 'ACTIVE',
        },
      }),
      prisma.role.upsert({
        where: { name: 'Manager' },
        update: {},
        create: {
          name: 'Manager',
          status: 'ACTIVE',
        },
      }),
    ]);

    // 2. Seed Users (without teamId for now)
    const [superUser, adminUser, managerUser] = await Promise.all([
      prisma.user.upsert({
        where: { email: 'superadmin@voicetotal.net' },
        update: {},
        create: {
          email: 'superadmin@voicetotal.net',
          password: await bcrypt.hash('superadmin01@', 10),
          firstName: 'super',
          lastName: 'admin',
          phone: '01700000000',
          roleId: superAdminRole.id,
          currentCreditAmount: new Prisma.Decimal(0),
          status: 'ACTIVE',
        },
      }),
      prisma.user.upsert({
        where: { email: 'tariq@orangetoolz.com' },
        update: {},
        create: {
          email: 'tariq@orangetoolz.com',
          password: await bcrypt.hash('tariq.87', 10),
          firstName: 'Admin',
          lastName: 'User',
          phone: '01700000001',
          roleId: adminRole.id,
          currentCreditAmount: new Prisma.Decimal(0),
          status: 'ACTIVE',
        },
      }),
      prisma.user.upsert({
        where: { email: 'tawshif.orangetoolz@gmail.com' },
        update: {},
        create: {
          email: 'tawshif.orangetoolz@gmail.com',
          password: await bcrypt.hash('tawshif.03', 10),
          firstName: 'Manager',
          lastName: 'User',
          phone: '01700000002',
          roleId: managerRole.id,
          currentCreditAmount: new Prisma.Decimal(0),
          status: 'ACTIVE',
        },
      }),
    ]);

    // 3. Create Teams and assign ownerId
    const [superTeam, adminTeam] = await Promise.all([
      prisma.team.create({
        data: {
          name: 'Super Admin Team',
          ownerId: superUser.id,
        },
      }),
      prisma.team.create({
        data: {
          name: 'Admin Team',
          ownerId: adminUser.id,
        },
      })
    ]);

    // 4. Update Users with their respective teamId
    await Promise.all([
      prisma.user.update({
        where: { id: superUser.id },
        data: { teamId: superTeam.id },
      }),
      prisma.user.update({
        where: { id: adminUser.id },
        data: { teamId: adminTeam.id },
      }),
      prisma.user.update({
        where: { id: managerUser.id },
        data: { teamId: adminTeam.id },
      }),
    ]);

    console.log('✅ Seed completed successfully');

      await prisma.billingPackage.createMany({
        data: [
          {
            name: 'Starter',
            status: PackageStatus.ACTIVE,
            cyclePeriod: CyclePeriod.MONTH,
            chargeAmount: 99,
            costPerVirtualNumber: 0.80,
            costPerCallMinute: 0.04,
            allowNegativeBalance: 5,
            trialFreeCredit: 0,
            // Description simulated in documentation only
          },
          {
            name: 'Professional',
            status: PackageStatus.ACTIVE,
            cyclePeriod: CyclePeriod.MONTH,
            chargeAmount: 299,
            costPerVirtualNumber: 0.50,
            costPerCallMinute: 0.03,
            allowNegativeBalance: 10,
            trialFreeCredit: 0,
          },
          {
            name: 'Enterprise',
            status: PackageStatus.ACTIVE,
            cyclePeriod: CyclePeriod.MONTH,
            chargeAmount: 599,
            costPerVirtualNumber: 0.20,
            costPerCallMinute: 0.01,
            allowNegativeBalance: 15,
            trialFreeCredit: 0,
          },
        ],
        skipDuplicates: true,
      });

      console.log('✅ Billing packages seeded successfully (without schema changes).');

      // 5. Assign Starter package to adminUser
      const starterPackage = await prisma.billingPackage.findFirst({
        where: { name: 'Starter' },
      });

      if (!starterPackage) {
        throw new Error('Starter package not found');
      }

      const now = new Date();

      function addMonths(date: Date, months: number): Date {
        const newDate = new Date(date.getTime());
        const d = newDate.getDate();
        newDate.setMonth(newDate.getMonth() + months);
        if (newDate.getDate() < d) {
          newDate.setDate(0);
        }
        return newDate;
      }

      const nextBillingDate = addMonths(now, 1);

      await prisma.userPackage.create({
        data: {
          userId: adminUser.id,
          teamId: adminTeam.id,
          packageId: starterPackage.id,
          status: 'ACTIVE',
          startDate: now,
          nextBillingDate: nextBillingDate,
          createdAt: now,
          updatedAt: now,
        },
      });

  } catch (error) {
    console.error('❌ Seed failed:', error);
  } finally {
    await prisma.$disconnect();
  }
}

// 👇 Wrap both seeds in one unified flow
async function main() {
  try {
    await seedData();
    console.log('🌱 Seeding complete!');
  } catch (err) {
    console.error('❌ Error while seeding:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();