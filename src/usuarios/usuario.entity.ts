import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 100 })
  nombre: string;

  @Column({ unique: true }) // El correo no se puede repetir
  email: string;

  // Es nullable (opcional) porque si el usuario entra con Google, no tendrá contraseña local
  @Column({ nullable: true })
  password_hash: string;

  // Es nullable porque si el usuario se registra con correo normal, no tendrá ID de Google
  @Column({ nullable: true })
  google_id: string;

  @Column({ default: 'admin' }) // Por ahora le daremos rol admin por defecto
  rol: string;
}