import { Body, Controller, HttpException, HttpStatus, Post, Req, Request, UseGuards } from '@nestjs/common';
import { PaymentService } from './payment.service';
import { InitializePaymentDto } from './dto/initialize-payment.dto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ManualTopUpDto } from './dto/create-manual-top-up.dto';
import { UserDto } from '../user/dto/user.dto';
import { AuthGuardWithoutPermission } from '@/common/guard/auth.guard-without-permission';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';

@ApiTags("Payment")
@Controller('payment')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService
  ) { }

  @ApiBearerAuth()
  @Post('initialize')
  async initializeStripePayment(
    @Body() dto: InitializePaymentDto) {
    console.log('PaymentController dto: ', dto); 
    return this.paymentService.initializeStripePayment(dto);
  }

  @ApiBearerAuth()
  @Post('webhook')
  async handleStripeWebhook(@Req() req: Request) {
    console.log('stripe webhoook');
    return this.paymentService.handleStripeWebhook(req);
  }

  @ApiBearerAuth()
  @Post("manual-topup")
  @UseGuards(AuthGuardWithoutPermission)
  async manualTopUp(
    @Request() request: { user: UserDto },
    @Body() dto: ManualTopUpDto) {
    return this.paymentService.manualTopUp(request.user, dto);
  }

  @ApiBearerAuth()
  @Post("auto-recharge")
  @UseGuards(AuthGuardWithoutPermission)
  async handleAutoRecharges() {
    return this.paymentService.handleAutoRecharges();
  }

  @ApiBearerAuth()
  @Post("change-payment-method")
  @UseGuards(AuthGuardWithoutPermission)
  async updateDefaultPaymentMethod(
    @Body('paymentMethodId') paymentMethodId: string,
    @Request() request: { user: UserDto }
  ) {
    if (!paymentMethodId) {
      throw new HttpException('paymentMethodId is required', HttpStatus.BAD_REQUEST);
    }
    return this.paymentService.updateDefaultPaymentMethod(request.user, paymentMethodId);
  }

  @ApiBearerAuth()
  @Post('cancel-subscriptions')
  @UseGuards(AuthGuardWithoutPermission)
  async cancelSubscriptions(
    @Request() request: { user: UserDto },
    @Body() dto: CancelSubscriptionDto
  ) {
    return this.paymentService.cancelUserSubscription(request.user, dto);
  }
  @ApiBearerAuth()
  @Post('process-cancel')
  @UseGuards(AuthGuardWithoutPermission)
  async testCancelSubscriptions() {
    await this.paymentService.processCancelSubscriptions();
    return { message: 'Cancel subscriptions processed successfully' };
  }
}
