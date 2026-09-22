import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('estructuras')
export class Estructura {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 100 })
  nombre: string;

  @Column({ length: 50 })
  tipo: string;

  // Usamos tipo 'decimal' para guardar coordenadas exactas
  @Column('decimal', { precision: 10, scale: 8, nullable: true })
  latitud: number;

  @Column('decimal', { precision: 11, scale: 8, nullable: true })
  longitud: number;

  @Column({ name: 'estado_riesgo', length: 50, default: 'Sin Riesgo' })
  estado_riesgo: string;
}