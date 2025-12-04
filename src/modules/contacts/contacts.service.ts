import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "nestjs-prisma";
import { BlockDuration, CreateBlockedNumberDto, UnblockNumberDto } from "./dto/contact-block.dto";
import { addDays } from "date-fns";
import { returnSuccess } from "@/common/helpers/response-handler.helper";
import { UserDto } from "../user/dto/user.dto";

@Injectable()
export class ContactsService {
  constructor(private prisma: PrismaService) { }

  async create(user: UserDto, dto: CreateBlockedNumberDto) {
    // Check if already blocked
    const alreadyBlocked = await this.prisma.blocked_number.findFirst({
      where: {
        user_id: user.id,
        pattern: dto.pattern,
      },
    });

    if (alreadyBlocked) {
      throw new BadRequestException('This number is already blocked.');
    }

    // // Find contact by number
    // const contact = await this.prisma.contacts.findFirst({
    //   where: {
    //     number: BigInt(dto.pattern),
    //     user_id: user.id,
    //   },
    // });

    // if (!contact) {
    //   throw new NotFoundException('Contact with this number not found.');
    // }

    // Calculate expiration date
    let expiresAt: Date | null = null;
    switch (dto.blockDuration) {
      case BlockDuration.DAYS_30:
        expiresAt = addDays(new Date(), 30);
        break;
      case BlockDuration.DAYS_60:
        expiresAt = addDays(new Date(), 60);
        break;
      case BlockDuration.DAYS_90:
        expiresAt = addDays(new Date(), 90);
        break;
      case BlockDuration.PERMANENT:
      default:
        expiresAt = null;
    }

    // Create block record
    const blockedNumber = await this.prisma.blocked_number.create({
      data: {
        pattern: dto.pattern,
        reason: dto.reason,
        block_duration: dto.blockDuration,
        expires_at: expiresAt,
        // contact_id: contact.id,
        user_id: user.id,
      },
    });

    return returnSuccess(200, "Number blocked successfully", blockedNumber);
  }

  async getBlockList(user: UserDto) {
    const [blockedNumbers, total, permanent, temporary] = await this.prisma.$transaction([
      this.prisma.blocked_number.findMany({
        where: { user_id: user.id },
      }),
      this.prisma.blocked_number.count({
        where: { user_id: user.id },
      }),
      this.prisma.blocked_number.count({
        where: {
          user_id: user.id,
          block_duration: 'PERMANENT',
        },
      }),
      this.prisma.blocked_number.count({
        where: {
          user_id: user.id,
          block_duration: { in: ['DAYS_30', 'DAYS_60', 'DAYS_90'] },
        },
      }),
    ]);
  
    return returnSuccess(200, 'Block list fetched successfully', {
      counts: {
        total,
        permanent,
        temporary,
      },
      blockedNumbers,
    });
  }

  async unblockNumber(user: UserDto, dto: UnblockNumberDto) {
    const blockedNumber = await this.prisma.blocked_number.findFirst({
      where: {
        id: dto.id,
        user_id: user.id
      },
    });
  
    if (!blockedNumber) {
      throw new BadRequestException('Number is not blocked.');
    }
  
    await this.prisma.blocked_number.delete({
      where: {
        id: blockedNumber.id,
      },
    });
  
    return returnSuccess(200, 'Number unblocked successfully');
  }
  
}