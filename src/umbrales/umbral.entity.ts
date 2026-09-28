import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';

// Umbrales climáticos que disparan una alerta (RF09).
// Se definen por TIPO de estructura (ej: un Silo aguanta distinto viento que un Invernadero).
@Entity('umbrales')
export class Umbral {
  @PrimaryGeneratedColumn()
  id: number;

  // Si se elimina el tipo de estructura, sus umbrales dejan de tener sentido.
  @ManyToOne(() => TipoEstructura, tipo => tipo.umbrales, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tipo_estructura_id' })
  tipo_estructura: TipoEstructura;

  // Velocidad de viento (km/h) sobre la cual se emite alerta. Ej: 80
  @Column({ type: 'int' })
  viento_max_kmh: number;

  // Precipitación acumulada (mm) sobre la cual se emite alerta.
  @Column({ type: 'int' })
  lluvia_max_mm: number;
}