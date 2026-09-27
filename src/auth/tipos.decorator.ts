import { SetMetadata } from '@nestjs/common';
import { TipoUsuario } from '../usuarios/usuario.entity'; // Asegúrate de que la ruta sea correcta

// Permite etiquetar si una ruta es solo para INTERNOS, CLIENTES o INVITADOS
export const Tipos = (...tipos: TipoUsuario[]) => SetMetadata('tipos_usuario', tipos);