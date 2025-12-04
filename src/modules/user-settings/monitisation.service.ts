import { Injectable, BadRequestException } from "@nestjs/common";
import { PrismaService } from "nestjs-prisma";
import { UserDto } from "../user/dto/user.dto";
import { UpdateMonetisationDto } from "./dto/update-monitisation.dto";
import { User } from "@prisma/client";

// Define the structure of a single monetization setting
type MonetisationSettings = {
  id: bigint;
  userId?: bigint; // Optional for global settings
  teamId?: bigint | null; // Optional and can be null
  settingKey: string;
  settingValue: string;
  status: string; // e.g., "ACTIVE" or "INACTIVE"
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class MonitisationService {
  constructor(private readonly prisma: PrismaService) { }

   async getUserMonetisation(user: User) {
    // Check for all user-specific monetization settings
    let monetisation: MonetisationSettings[] =
      await this.prisma.userSetting.findMany({
        where: {
          userId: user.id,
          status: "ACTIVE",
          settingKey: {
            in: ['revenue_amount', 'maturity_threshold_value'],
          }
        }
      });

    // If no user-specific settings are found, fall back to global settings
    if (!monetisation || monetisation.length === 0) {
      // Fetch all active global settings
      const globalMonetisationDetails =
        await this.prisma.globalUserSetting.findMany({
          where: {
            status: "ACTIVE",
            settingKey: {
              in: ['revenue_amount', 'maturity_threshold_value'],
            }
          }
        });

      // Create user-specific settings from global settings
      monetisation = await Promise.all(
        globalMonetisationDetails.map(async (globalSetting) => {
          return await this.prisma.userSetting.create({
            data: {
              userId: user.id,
              teamId: user.teamId || null, // Use user's teamId or null
              settingKey: globalSetting.settingKey,
              settingValue: globalSetting.settingValue,
              status: globalSetting.status || "ACTIVE"
            }
          });
        })
      );
    }

    // Return the response with all retrieved settings
    return {
      status: 200,
      message: "Monetisation settings retrieved successfully.",
      data: monetisation // Array of settings
    };
  }

  async getMonetisation(user: UserDto) {
    // Check for all user-specific monetization settings
    let monetisation: MonetisationSettings[] =
      await this.prisma.userSetting.findMany({
        where: {
          userId: user.id,
          status: "ACTIVE",
          settingKey: {
            in: ['revenue_amount', 'maturity_threshold_value'],
          }
        }
      });

    // If no user-specific settings are found, fall back to global settings
    if (!monetisation || monetisation.length === 0) {
      // Fetch all active global settings
      const globalMonetisationDetails =
        await this.prisma.globalUserSetting.findMany({
          where: {
            status: "ACTIVE",
            settingKey: {
              in: ['revenue_amount', 'maturity_threshold_value'],
            }
          }
        });

      // Create user-specific settings from global settings
      monetisation = await Promise.all(
        globalMonetisationDetails.map(async (globalSetting) => {
          return await this.prisma.userSetting.create({
            data: {
              userId: user.id,
              teamId: user.teamId || null, // Use user's teamId or null
              settingKey: globalSetting.settingKey,
              settingValue: globalSetting.settingValue,
              status: globalSetting.status || "ACTIVE"
            }
          });
        })
      );
    }

    // Return the response with all retrieved settings
    return {
      status: 200,
      message: "Monetisation settings retrieved successfully.",
      data: monetisation // Array of settings
    };
  }

  async updateMonetisation(user: UserDto, setting: UpdateMonetisationDto) {

    console.log('setting', setting);

    const { revenue_amount, maturity_threshold_value } = setting;

    const updates: { key: string; value: number }[] = [];

    if (revenue_amount !== undefined) {
      updates.push({ key: 'revenue_amount', value: revenue_amount });
    }

    if (maturity_threshold_value !== undefined) {
      updates.push({ key: 'maturity_threshold_value', value: maturity_threshold_value });
    }

    console.log('updates', updates);

    for (const item of updates) {

      const updateResponse = await this.prisma.userSetting.upsert({
        where: {
          ux_us_key: {
            userId: user.id,
            teamId: user.teamId,
            settingKey: item.key,
          },
        },
        update: {
          settingValue: item.value.toString(),
          updatedAt: new Date(),
        },
        create: {
          userId: user.id,
          teamId: user.teamId,
          settingKey: item.key,
          settingValue: item.value.toString(),
          status: 'ACTIVE',
        },
      });

      console.log('updateResponse', updateResponse);

    }

    return { message: 'Monetisation settings saved successfully.' };
  }
  async updateMonetisationForSuperAdmin(user: UserDto, setting: UpdateMonetisationDto) {
    if (user.roleName.toLowerCase() !== 'super_admin') {
      throw new BadRequestException('Only super admin can access this route.');
    }
    const { revenue_amount, maturity_threshold_value } = setting;

    const updates: { key: string; value: number }[] = [];

    if (revenue_amount !== undefined) {
      updates.push({ key: 'revenue_amount', value: revenue_amount });
    }

    if (maturity_threshold_value !== undefined) {
      updates.push({ key: 'maturity_threshold_value', value: maturity_threshold_value });
    }

    console.log('updates---------', updates);

    // Process all updates
    for (const item of updates) {
      // Since settingKey is not guaranteed unique, check if a record exists
      const existingSetting = await this.prisma.globalUserSetting.findFirst({
        where: {
          settingKey: item.key,
          status: 'ACTIVE',
        },
      });

      const updateResponse = await this.prisma.globalUserSetting.upsert({
        where: {
          id: existingSetting ? existingSetting.id : BigInt(0), // Use id if exists, else 0 (will create new)
        },
        update: {
          settingValue: item.value.toString(),
          updatedAt: new Date(),
        },
        create: {
          settingKey: item.key,
          settingValue: item.value.toString(),
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });

      console.log('updateResponse==========', updateResponse);
    }

    return { message: 'Monetisation settings saved successfully.' };
  }

  async getMonetisationForSuperAdmin(user: UserDto) {
    if(user.roleName.toLowerCase() !== 'super_admin') {
      throw new BadRequestException('Only super admin can access this route.');
    }
    const monetisation = await this.prisma.globalUserSetting.findMany({
      where: {
        settingKey: {
          in: ['revenue_amount', 'maturity_threshold_value'],
        }
      }
    });
    return {
      status: 200,
      message: "Monetisation settings retrieved successfully.",
      data: monetisation // Array of settings
    };
  }
}
