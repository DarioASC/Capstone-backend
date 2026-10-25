import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany, JoinColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Empresa } from '../empresas/empresa.entity';
import { TipoEstructura } from '../tipos-estructura/tipo-estructura.entity';
import { Alerta } from '../alertas/alerta.entity';
import { Inspeccion } from '../inspecciones/inspeccion.entity';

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

  // --- Ficha técnica (opcional): sirve para estimar cuánto aguanta la estructura ---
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

  // --- Umbral PROPIO de esta estructura (opcional) ---
  // Si ambos están definidos, la vigilancia climática usa estos valores en vez del umbral
  // de su tipo. Se fijan solo desde la pantalla de Umbrales (nunca por el PUT de la estructura).
  @Column({ type: 'int', nullable: true })
  umbral_viento_kmh: number | null;

  @Column({ type: 'int', nullable: true })
  umbral_lluvia_mm: number | null;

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