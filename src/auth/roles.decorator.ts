import { SetMetadata } from '@nestjs/common';

// Permite usar @Roles('admin', 'inspector') en los controladores
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);