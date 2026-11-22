import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany, OneToOne, JoinColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Empresa } from '../empresas/empresa.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';
import { Alerta } from '../alertas/alerta.entity';
import { Inspeccion } from '../inspecciones/inspeccion.entity';
import { FichaTecnicaEstructura } from './ficha-tecnica.entity';
import { UmbralEstructura } from './umbral-estructura.entity';

// MySQL devuelve los DECIMAL como texto ("-33.45000000"). Este transformer los
// convierte a número para que la API entregue latitud/longitud como number.
const decimalANumero = {
  to: (valor: number) => valor,
  from: (valor: string | null) => (valor === null ? null : parseFloat(valor)),
};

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

  @Column('decimal', { precision: 10, scale: 8, transformer: decimalANumero })
  latitud: number;

  @Column('decimal', { precision: 11, scale: 8, transformer: decimalANumero })
  longitud: number;

  @Column({ length: 50, default: 'Sin Riesgo' })
  estado_riesgo: string;

  // Ficha técnica y umbral propio: viven en sus propias tablas (relación 1:1, opcionales).
  // Se cargan solo cuando hacen falta (relations: { ficha: true, umbral: true }).
  @OneToOne(() => FichaTecnicaEstructura, ficha => ficha.estructura)
  ficha: FichaTecnicaEstructura | null;

  @OneToOne(() => UmbralEstructura, umbral => umbral.estructura)
  umbral: UmbralEstructura | null;

  // Baja lógica (RF06): false = dada de baja, sigue existiendo para el historial.
  @Column({ default: true })
  activo: boolean;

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