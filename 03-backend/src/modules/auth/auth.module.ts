import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type ms from 'ms';
import { Store, User, UserStore } from '../../database/entities/index.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtStrategy } from './jwt.strategy.js';
import { LoginAttemptsService } from './login-attempts.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Store, UserStore]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // `!` o'rinli: bu qiymatlar `envValidationSchema` da majburiy qilingan,
        // ya'ni ilova ularsiz umuman ishga tushmaydi.
        secret: config.get<string>('jwt.secret')!,
        signOptions: { expiresIn: config.get<string>('jwt.expiresIn')! as ms.StringValue },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, LoginAttemptsService],
  exports: [AuthService],
})
export class AuthModule {}
