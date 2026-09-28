import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Empresa } from '../empresas/empresa.entity';

// Enum para emular el comportamiento de Microsoft Entra ID (Member vs Guest)
export enum TipoUsuario {
  INTERNO = 'INTERNO',                   // Staff de tu aplicación (Desarrolladores, Soporte)
  EXTERNO_CLIENTE = 'EXTERNO_CLIENTE',   // Usuario regular de la empresa que contrata
  EXTERNO_INVITADO = 'EXTERNO_INVITADO'  // Auditor o contratista temporal (Guest)
}

@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 100 })
  nombre: string;

  @Column({ unique: true })
  email: string;

  @Column({ nullable: true })
  password_hash: string;

  @Column({ nullable: true })
  google_id: string;

  // --- NUEVA LÓGICA DE ROLES Y TIPOS (Estilo Entra ID) ---
  @Column({ type: 'enum', enum: TipoUsuario, default: TipoUsuario.EXTERNO_CLIENTE })
  tipo_usuario: TipoUsuario;

  // El rol específico dentro de su tipo (ej: admin, inspector).
  // Solo aplica a INTERNO y EXTERNO_INVITADO; EXTERNO_CLIENTE va sin rol (null).
  @Column({ type: 'varchar', length: 50, nullable: true })
  rol: string | null;

  // --- NUEVA LÓGICA DE PRIVACIDAD (Legislación Chilena) ---
  // Baja lógica (RF07): un usuario desactivado no puede iniciar sesión ni usar
  // un token que ya tenía emitido, pero su historial queda intacto para trazabilidad.
  @Column({ default: true })
  activo: boolean;

  @Column({ default: false })
  acepta_terminos: boolean;

  @Column({ type: 'timestamp', nullable: true })
  fecha_aceptacion_terminos: Date | null; // Crucial para auditorías legales

  @ManyToOne(() => Empresa, empresa => empresa.usuarios, { nullable: true })
  @JoinColumn({ name: 'empresa_id' })
  empresa: Empresa;

  @CreateDateColumn()
  fecha_creacion: Date;

  @UpdateDateColumn()
  fecha_actualizacion: Date;
}