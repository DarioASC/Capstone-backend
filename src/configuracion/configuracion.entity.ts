import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

// Un ajuste del sistema editable desde el panel (claves de API, modelos, parámetros de sismos).
// Si el ajuste es secreto, `valor` se guarda CIFRADO (nunca en texto plano).
@Entity('configuracion_api')
export class ConfiguracionApi {
  @PrimaryColumn({ type: 'varchar', length: 60 })
  clave: string;

  @Column({ type: 'text' })
  valor: string;

  @Column({ type: 'boolean', default: false })
  secreto: boolean;

  @UpdateDateColumn()
  actualizado: Date;
}
