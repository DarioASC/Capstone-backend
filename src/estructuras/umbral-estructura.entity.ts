import { Entity, PrimaryGeneratedColumn, Column, OneToOne, JoinColumn } from 'typeorm';
import { Estructura } from './estructura.entity';

// Umbral climático PROPIO de una estructura (relación 1:1, opcional). Es el único que se usa
// para vigilarla: sin fila aquí, la estructura no se monitorea. Ambos valores van juntos.
@Entity('umbrales_estructura')
export class UmbralEstructura {
  @PrimaryGeneratedColumn()
  id: number;

  @OneToOne(() => Estructura, estructura => estructura.umbral, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'estructura_id' })
  estructura: Estructura;

  // Velocidad de viento (km/h) sobre la cual se emite alerta.
  @Column({ type: 'int' })
  umbral_viento_kmh: number;

  // Precipitación acumulada (mm) sobre la cual se emite alerta.
  @Column({ type: 'int' })
  umbral_lluvia_mm: number;
}
