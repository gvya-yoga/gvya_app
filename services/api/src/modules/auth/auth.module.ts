import { Global, Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { FirebaseAdminService } from './firebase-admin.service';
import { FirebaseAuthGuard } from './firebase-auth.guard';
import { RolesGuard } from './roles.guard';

@Global()
@Module({
  providers: [FirebaseAdminService, AuthService, FirebaseAuthGuard, RolesGuard],
  exports: [FirebaseAdminService, AuthService, FirebaseAuthGuard, RolesGuard],
})
export class AuthModule {}
