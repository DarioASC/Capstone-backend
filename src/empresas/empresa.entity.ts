import { Entity, PrimaryGeneratedColumn, Column, OneToMany, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Usuario } from '../usuarios/usuario.entity';
import { Estructura } from '../estructuras/estructura.entity';

@Entity('empresas')
export class Empresa {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 20, unique: true, nullable: true })
  rut: string;

  @Column({ length: 150 })
  nombre: string;

  @Column({ length: 255, nullable: true })
  direccion: string;

  @Column({ length: 50, nullable: true })
  telefono_contacto: string;

  // Baja lógica: una empresa desactivada no se borra (conserva su historial)
  // pero deja de ofrecerse al asignarla a usuarios.
  @Column({ default: true })
  activo: boolean;

  // Relación 1:N con Usuarios
  @OneToMany(() => Usuario, usuario => usuario.empresa)
  usuarios: Usuario[];

  // Relación 1:N con Estructuras
  @OneToMany(() => Estructura, estructura => estructura.empresa)
  estructuras: Estructura[];

  // Campos calculados (no son columnas): se llenan solo en el listado.
  cantidad_usuarios?: number;
  cantidad_estructuras?: number;

  @CreateDateColumn()
  fecha_creacion: Date;

  @UpdateDateColumn()
  fecha_actualizacion: Date;
}
