import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "nestjs-prisma";
import { UserDto } from "../user/dto/user.dto";
import { AddTeamMemberDto, UserStatus } from "./dto/create-team.dto";
import { AdminTeamMemberQueryDto, BulkMemberAssignVirtualNumbersDto, DeleteTeamMemberDto, EditTeamMemberDto, GetVirtualNumbersQueryDto, MemberAssingVirtualNumberDto, MemberUnAssignVirtualNumberDto } from "./dto/edit-team.dto";
import { Delete } from "@aws-sdk/client-s3";
import { EmailService } from "../email/email.service";
import { generateRandomPassword } from "@/common/custom/generate-password";
import bcrypt from "bcrypt";
import { USER__ROLE__MANAGER } from "@/config/constant";
import { PackageStatus, YesNo } from "@prisma/client";

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,

  ) { }

  async getTeamMemberVirtualNumbers(user: UserDto, query: GetVirtualNumbersQueryDto) {
    const memberId = query.memberId ? BigInt(query.memberId) : null;

    if (!memberId) {
      return {
        status: 400,
        message: "Missing required memberId.",
        data: []
      };
    }

    const result = await this.prisma.$queryRawUnsafe<any[]>(`
        SELECT 
          vna.id AS id,
          vna.team_id AS teamId,
          vna.user_id AS userId,
          vna.status AS status,
          vn.id AS virtualNumberId,
          vn.virtual_number AS virtualNumber,
          vn.campaign_name AS campaignName
        FROM virtual_number_assignments vna
        JOIN virtual_numbers vn ON vna.virtual_number_id = vn.id
        WHERE vna.team_id = ?
          AND vna.status = 'ACTIVE'
          AND vna.user_id = ?
      `, user.teamId, memberId);

    return {
      status: 200,
      message: "Member virtual numbers fetched successfully.",
      data: result
    };
  }



  async getTeamMembers(user: UserDto) {
    const members = await this.prisma.user.findMany({
      where: {
        parentId: user.id,
        //status : 'ACTIVE',
        teamId: user.teamId
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
        phone: true,
        role: true
      },
      orderBy: {
        createdAt: "desc"
      }
    });

    return {
      status: 200,
      message: "Team members fetched successfully.",
      data: members
    };
  }

  async getAdminTeamMembers(user: AdminTeamMemberQueryDto) {
    const members = await this.prisma.$queryRawUnsafe<any[]>(`
    SELECT 
      u.id,
      u.email,
      u.first_name AS firstName,
      u.last_name AS lastName,
      u.status,
      u.created_at AS createdAt,
      u.phone,
      r.name AS role,
      (
        SELECT COUNT(*) 
        FROM virtual_number_assignments vna 
        WHERE vna.user_id = u.id AND vna.status = 'ACTIVE'
      ) AS totalVirtualNumberCount
    FROM users u
    INNER JOIN roles r ON u.role_id = r.id
    WHERE u.parent_id = ? AND u.status = 'ACTIVE'
    ORDER BY u.created_at DESC
  `, Number(user.userId));

    return {
      status: 200,
      message: "Team members fetched successfully.",
      data: members
    };
  }


  async addMemberUnderUser(user: UserDto, dto: AddTeamMemberDto) {

    const userPackageData = await this.prisma.userPackage.findFirst({
      where: {
        userId: user.id,
        status: PackageStatus.ACTIVE
      }
    });

    console.log('userPackageData', userPackageData);

    const billingPackageData = await this.prisma.billingPackage.findFirst({
      where: {
        id: userPackageData.packageId
      }
    });

    console.log('billingPackageData', billingPackageData);

    const maxUserAllow = billingPackageData.maxUsers;

    console.log('maxUserAllow', maxUserAllow);

    const currentUserCount = await this.prisma.user.count({
      where: {
        parentId: user.id,
        teamId: user.teamId,
        status: {
          in: [UserStatus.ACTIVE, UserStatus.PENDING, UserStatus.NEED_TO_RESET_CREDENTIAL]
        }
      }
    });

    console.log('currentUserCount', currentUserCount);

    if (currentUserCount >= maxUserAllow) {
      throw new BadRequestException("You reach your max user limit.");
    }

    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email }
    });

    if (existing) {
      throw new BadRequestException("User with this email already exists.");
    }

    const tempPassword = generateRandomPassword();
    console.log("Generated Password:", tempPassword);

    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    await this.emailService.sendEmail({
      to: dto.email,
      subject: 'Welcome to the Team!',
      body: `
      <p>Hello ${dto.first_name},</p>
      <p>Your login password is: <strong>${tempPassword}</strong></p>
      <p>
        <a href="https://app.voicetotal.com/signin" target="_blank" style="display:inline-block;padding:10px 15px;background:#0052cc;color:white;text-decoration:none;border-radius:4px;">
          Log In to Your Account
        </a>
      </p>
        <br/>
      <p>Best regards,</p>
      <p>VoiceTotal Notification System</p>
    `,
      user_id: BigInt(user.id),
      team_id: BigInt(user.teamId),
    });


    const newUser = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword, // You can replace this with invite logic
        rawPassword: tempPassword,
        firstName: dto.first_name,
        lastName: dto.last_name,
        parentId: user.id,
        teamId: user.teamId,
        roleId: USER__ROLE__MANAGER,
        phone: dto.phone,
        status: "PENDING" as UserStatus.PENDING,
        isEmailVerified: YesNo.YES
      }
    });

    // (Optional) Send email after creation
    // await this.appMailerService.sendTeamInvite(dto.email, dto.first_name);

    return {
      status: 201,
      message: "Team member added successfully.",
      data: newUser
    };
  }



  async editMemberUnderUser(user: UserDto, dto: EditTeamMemberDto) {
    // Check if the member exists and belongs to the user's team
    const member = await this.prisma.user.findUnique({
      where: {
        id: Number(dto.id),
        parentId: user.id,
        teamId: user.teamId
      }
    });

    if (!member) {
      throw new BadRequestException(
        "Team member not found or you don't have permission."
      );
    }

    // Check if the new email (if provided) is already taken
    if (dto.email && dto.email !== member.email) {
      const existing = await this.prisma.user.findUnique({
        where: { email: dto.email }
      });
      if (existing) {
        throw new BadRequestException("Email is already in use.");
      }
    }

    // Update the member
    const updatedMember = await this.prisma.user.update({
      where: { id: Number(dto.id) },
      data: {
        firstName: dto.first_name,
        lastName: dto.last_name,
        email: dto.email ?? member.email,
        phone: dto.phone ?? member.phone,
        // roleId: BigInt(role.id),
        status: dto.status
      }
    });

    return {
      status: 200,
      message: "Team member updated successfully.",
      data: updatedMember
    };
  }

  async teamMemberDelete(user: UserDto, dto: DeleteTeamMemberDto) {
    // Check if the member exists and belongs to the user's team
    const member = await this.prisma.user.findUnique({
      where: {
        id: Number(dto.id),
        parentId: user.id,
        teamId: user.teamId
      }
    });

    if (!member) {
      throw new BadRequestException(
        "Team member not found or you don't have permission."
      );
    }

    await this.prisma.user.delete({
      where: { id: Number(dto.id) }
    });

    return {
      status: 200,
      message: "Team member deleted successfully."
    };
  }

  async bulkAssignVirtualNumbers(user: UserDto, dto: BulkMemberAssignVirtualNumbersDto) {

    const assignments = dto.virtualNumberIds.map((vnId) => ({
      userId: BigInt(dto.memberId),
      teamId: user.teamId,
      virtualNumberId: BigInt(vnId),
      status: 'ACTIVE',
    }));

    //Optional: Delete previous assignments for these numbers first if needed
    await this.prisma.virtualNumberAssignment.deleteMany({
      where: {
        virtualNumberId: { in: dto.virtualNumberIds.map(id => BigInt(id)) },
      },
    });

    const result = await this.prisma.virtualNumberAssignment.createMany({
      data: assignments,
      skipDuplicates: true, // just in case there's overlap
    });


    return {
      status: 200,
      message: "Team member number assign successfully.",
      data: result
    };
  }

  async memberAssingVirtualNumber(user: UserDto, dto: MemberAssingVirtualNumberDto) {
    let assignment = await this.prisma.virtualNumberAssignment.findFirst({
      where: {
        virtualNumberId: BigInt(Number(dto.virtualNumberId)),
        userId: BigInt(Number(dto.memberId)),
        teamId: user.teamId,
        status: 'ACTIVE',
      },
    });

    if (!assignment) {
      assignment = await this.prisma.virtualNumberAssignment.create({
        data: {
          virtualNumberId: BigInt(Number(dto.virtualNumberId)),
          userId: BigInt(Number(dto.memberId)),
          teamId: user.teamId,
          status: 'ACTIVE',
        },
      });
    }

    return {
      status: 200,
      message: "Team member number assign successfully.",
      data: assignment
    };
  }

  async memberUnAssignVirtualNumber(user: UserDto, dto: MemberUnAssignVirtualNumberDto) {
    const memberId = BigInt(dto.memberId);
    const virtualNumberId = BigInt(dto.virtualNumberId);

    // 🔍 First, check if assignment exists
    const assignment = await this.prisma.virtualNumberAssignment.findFirst({
      where: {
        userId: memberId,
        virtualNumberId,
        teamId: user.teamId,
        status: 'ACTIVE',
      },
    });

    if (!assignment) {
      return {
        status: 404,
        message: 'No active assignment found for this member and virtual number.',
        data: {},
      };
    }

    // 🗑️ Delete the assignment
    await this.prisma.virtualNumberAssignment.delete({
      where: {
        id: assignment.id,
      },
    });

    return {
      status: 200,
      message: 'Virtual number unassigned (deleted) successfully.',
      data: {},
    };

  }


}
