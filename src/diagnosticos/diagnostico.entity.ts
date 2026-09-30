import { Entity, PrimaryGeneratedColumn, Column, OneToOne, ManyToOne, JoinColumn } from 'typeorm';
import { Inspeccion } from '../inspecciones/inspeccion.entity';
import { Usuario } from '../usuarios/usuario.entity';

// Clasificación del daño (RF04): mismos niveles que muestra el ERS.
export enum NivelDano {
  SIN_DANO = 'SIN_DANO',
  DANO_MODERADO = 'DANO_MODERADO',
  DANO_CRITICO = 'DANO_CRITICO'
}

// Resultado del análisis de IA para UNA inspección (relación 1:1).
@Entity('diagnosticos')
export class Diagnostico {
  @PrimaryGeneratedColumn()
  id: number;

  // unique: la relación 1:1 se garantiza también a nivel de base de datos.
  @OneToOne(() => Inspeccion, inspeccion => inspeccion.diagnostico, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'inspeccion_id' })
  inspeccion: Inspeccion;

  // Respuesta cruda de Gemini, guardada para auditoría.
  @Column({ type: 'text', nullable: true })
  payload_ia_json: string | null;

  @Column({ type: 'enum', enum: NivelDano })
  nivel_dano: NivelDano;

  // true si un supervisor confirmó o sobreescribió el resultado de la IA (RF11).
  @Column({ default: false })
  validacion_manual: boolean;

  // Quién y cuándo hizo esa validación manual (trazabilidad, RF10). Ambos quedan
  // en null mientras el diagnóstico siga siendo el que entregó la IA sin tocar.
  @ManyToOne(() => Usuario, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'validado_por_id' })
  validado_por: Usuario | null;

  @Column({ type: 'datetime', nullable: true })
  fecha_validacion: Date | null;
}