import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Estructura } from '../estructuras/estructura.entity';

// Alerta climática emitida cuando las variables superan los umbrales (RF01).
// Sin onDelete CASCADE a propósito: el historial de alertas es parte de la
// trazabilidad (RF05), no debe borrarse en silencio al eliminar una estructura.
@Entity('alertas')
export class Alerta {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Estructura, estructura => estructura.alertas, { nullable: false })
  @JoinColumn({ name: 'estructura_id' })
  estructura: Estructura;

  @CreateDateColumn({ name: 'fecha_emision' })
  fecha_emision: Date;

  @Column({ length: 500 })
  descripcion: string;

  // true cuando ya se envió la notificación (correo/SMS) al administrador.
  @Column({ default: false })
  notificada: boolean;
}