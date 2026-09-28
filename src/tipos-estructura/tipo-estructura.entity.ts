import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { Estructura } from '../estructuras/estructura.entity';
import { Umbral } from '../umbrales/umbral.entity';

@Entity('tipos_estructura')
export class TipoEstructura {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 100, unique: true })
  nombre: string; // Ej: "Silo", "Bodega", "Invernadero"

  @OneToMany(() => Estructura, estructura => estructura.tipo_estructura)
  estructuras: Estructura[];

  // Umbrales climáticos configurados para este tipo de estructura (RF09)
  @OneToMany(() => Umbral, umbral => umbral.tipo_estructura)
  umbrales: Umbral[];
}