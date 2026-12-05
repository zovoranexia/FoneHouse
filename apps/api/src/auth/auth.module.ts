import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthMaintenanceService } from './auth-maintenance.service';
import { AuthService } from './auth.service';
import { PrincipalService } from './principal.service';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, PrincipalService, AuthMaintenanceService],
  exports: [AuthService, PrincipalService, AuthMaintenanceService],
})
export class AuthModule {}
