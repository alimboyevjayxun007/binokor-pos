import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Unit } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Unit])],
  controllers: [],
  providers: [],
  exports: [],
})
export class UnitsModule {}
