import { BullBoardModule } from "@bull-board/nestjs";
import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";

import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { FastifyAdapter } from "./bull-board-fastify.adapter";
import { authMiddleware } from "./bull-board.auth.middleware";

@Module({
  imports: [
    BullBoardModule.forFeature({
      adapter: BullMQAdapter,
      name: QUEUE_NAMES.DAILY_CALL_REPORT
    }, {
      name: QUEUE_NAMES.AUTO_RECHARGE,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.AUTO_VIRTUAL_NUMBER_RENEW,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.WEEKLY_CALL_REPORT,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.MONTHLY_CALL_REPORT,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.WEEKLY_CALL_PROFIT_REPORT,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.MONTHLY_CALL_PROFIT_REPORT,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.CANCEL_SUBSCRIPTION,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.BULK_ASSIGN,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.BULK_PURCHASE,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.PACKAGE_RENEW,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.BULK_PURCHASE_FROM_CSV,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.TRIAL_USER_ACTIVATION,
      adapter: BullMQAdapter
    }, {
      name: QUEUE_NAMES.DEACTIVATE_ACCOUNT,
      adapter: BullMQAdapter
    }
    ),
    BullBoardModule.forRoot({
      route: "/queues",
      adapter: FastifyAdapter
    })
  ]
})
export class BullBoardAuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(
        authMiddleware(
          process.env.BULL_BOARD_USERNAME,
          process.env.BULL_BOARD_PASSWORD
        )
      )
      .forRoutes("/queues");
  }
}
