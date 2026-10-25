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

  // 'CLIMA' (umbral de viento/lluvia superado) o 'SISMO' (sismo cercano, USGS).
  @Column({ type: 'varchar', length: 10, default: 'CLIMA' })
  tipo: string;

  // Para alertas de sismo: id del evento en USGS. Evita alertar dos veces el mismo sismo.
  @Column({ type: 'varchar', length: 60, nullable: true })
  evento_externo_id: string | null;

  @Column({ length: 500 })
  descripcion: string;

  // true cuando ya se envió la notificación por correo.
  @Column({ default: false })
  notificada: boolean;

  // Si el broker reintenta, no se vuelve a enviar un correo ya enviado.
  @Column({ default: false })
  correo_enviado: boolean;
}