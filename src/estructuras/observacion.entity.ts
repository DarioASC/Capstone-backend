import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Estructura } from './estructura.entity';
import { Usuario } from '../usuarios/usuario.entity';

// Observación escrita por el personal sobre una estructura (grietas nuevas, humedad,
// reparaciones, cambios de uso...). Es un registro de trazabilidad: no se edita.
@Entity('observaciones_estructura')
export class ObservacionEstructura {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Estructura, { nullable: false })
  @JoinColumn({ name: 'estructura_id' })
  estructura: Estructura;

  // Quién la escribió. Si esa persona retira su consentimiento, su nombre queda
  // anonimizado y aquí se mostrará como "Usuario eliminado".
  @ManyToOne(() => Usuario, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario | null;

  @Column({ type: 'varchar', length: 1000 })
  texto: string;

  @CreateDateColumn()
  fecha: Date;
}
