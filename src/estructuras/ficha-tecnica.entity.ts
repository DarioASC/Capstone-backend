import { Entity, PrimaryGeneratedColumn, Column, OneToOne, JoinColumn } from 'typeorm';
import { Estructura } from './estructura.entity';

// MySQL devuelve los DECIMAL como texto ("42.00"): se convierten a número.
const decimalANumero = {
  to: (valor: number | null) => valor,
  from: (valor: string | null) => (valor === null ? null : parseFloat(valor)),
};

// Ficha técnica de una estructura (relación 1:1, opcional): los datos que permiten estimar
// cuánto viento o lluvia aguanta. Solo existe una fila si se registró al menos un dato.
@Entity('fichas_tecnicas')
export class FichaTecnicaEstructura {
  @PrimaryGeneratedColumn()
  id: number;

  // Una estructura tiene como máximo UNA ficha (OneToOne crea la restricción UNIQUE).
  // Si la estructura se elimina, su ficha deja de tener sentido.
  @OneToOne(() => Estructura, estructura => estructura.ficha, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'estructura_id' })
  estructura: Estructura;

  @Column({ type: 'varchar', length: 30, nullable: true })
  material: string | null;

  @Column('decimal', { precision: 7, scale: 2, nullable: true, transformer: decimalANumero })
  altura_m: number | null;

  @Column({ type: 'int', nullable: true })
  anio_construccion: number | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  estado_conservacion: string | null;

  // Viento máximo (km/h) para el que fue diseñada, según plano o ingeniero.
  @Column({ type: 'int', nullable: true })
  viento_diseno_kmh: number | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  descripcion_tecnica: string | null;
}
