import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Usuario } from '../usuarios/usuario.entity';
import { Estructura } from '../estructuras/estructura.entity';

export enum EstadoInspeccion {
  PENDIENTE = 'PENDIENTE',
  PROCESANDO = 'PROCESANDO',
  COMPLETADO = 'COMPLETADO',
  ERROR = 'ERROR'
}

@Entity('inspecciones')
export class Inspeccion {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Usuario)
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario;

  @ManyToOne(() => Estructura)
  @JoinColumn({ name: 'estructura_id' })
  estructura: Estructura;

  @CreateDateColumn()
  fecha: Date;

  @Column({ type: 'text', nullable: true })
  imagen_url: string;

  // Uso de ENUM para estandarizar estados
  @Column({ type: 'enum', enum: EstadoInspeccion, default: EstadoInspeccion.PENDIENTE })
  estado_procesamiento: EstadoInspeccion;
}