import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany, JoinColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Empresa } from '../empresas/empresa.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';
import { Alerta } from '../alertas/alerta.entity';
import { Inspeccion } from '../inspecciones/inspeccion.entity';

@Entity('estructuras')
export class Estructura {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 150 })
  nombre: string;

  // Reemplazamos el string por una relación a TipoEstructura
  @ManyToOne(() => TipoEstructura, tipo => tipo.estructuras, { nullable: true })
  @JoinColumn({ name: 'tipo_estructura_id' })
  tipo_estructura: TipoEstructura;

  @Column('decimal', { precision: 10, scale: 8 })
  latitud: number;

  @Column('decimal', { precision: 11, scale: 8 })
  longitud: number;

  @Column({ length: 50, default: 'Sin Riesgo' })
  estado_riesgo: string;

  // Seguridad: La estructura ahora pertenece a una empresa
  @ManyToOne(() => Empresa, empresa => empresa.estructuras, { nullable: true })
  @JoinColumn({ name: 'empresa_id' })
  empresa: Empresa;

  // Alertas climáticas emitidas para esta estructura (RF01)
  @OneToMany(() => Alerta, alerta => alerta.estructura)
  alertas: Alerta[];

  // Historial de inspecciones de esta estructura (RF10)
  @OneToMany(() => Inspeccion, inspeccion => inspeccion.estructura)
  inspecciones: Inspeccion[];

  @CreateDateColumn()
  fecha_creacion: Date;

  @UpdateDateColumn()
  fecha_actualizacion: Date;
}