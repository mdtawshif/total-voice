import { Body, Controller, Delete, Get, Post, Query, Req, Request, UseGuards } from '@nestjs/common';
import { ContactsService } from './contacts.service';
import { AuthGuardWithoutPermission } from '@/common/guard/auth.guard-without-permission';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateBlockedNumberDto, UnblockNumberDto } from './dto/contact-block.dto';
import { UserDto } from '../user/dto/user.dto';


@Controller("contacts")
@ApiTags("Contacts")
export class ContactsController {
  constructor(private readonly blockedNumbersService: ContactsService) { }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("block-number")
  async create(
    @Body() dto: CreateBlockedNumberDto,
    @Request() req: { user: UserDto }
  ) {
    return this.blockedNumbersService.create(req.user, dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("block-list")
  async getBlockList(
    @Request() req: { user: UserDto }
  ) {
    return this.blockedNumbersService.getBlockList(req.user);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Delete("unblock-number")
  async unblockNumber(
    @Query() query: UnblockNumberDto,
    @Request() req: { user: UserDto }
  ) {
    return this.blockedNumbersService.unblockNumber(req.user, query);
  }
}
