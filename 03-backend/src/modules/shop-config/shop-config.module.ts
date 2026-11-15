import { Module } from '@nestjs/common';
import { ShopConfigController } from './shop-config.controller.js';

/** DE-FIX band 1 — `GET /config/receipt` (POS-02 chek rekvizitlari). */
@Module({
  controllers: [ShopConfigController],
})
export class ShopConfigModule {}
