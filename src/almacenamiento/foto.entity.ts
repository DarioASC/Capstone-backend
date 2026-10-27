import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

// Fotografía de una inspección guardada en la base de datos.
// Así la ven todos los backends que compartan la base (cada PC o servidor), en vez de
// quedar encerrada en la carpeta "uploads" de la máquina que la recibió.
// La "clave" es la misma que se guarda en inspecciones.imagen_url (UUID + extensión).
@Entity('fotos')
export class Foto {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  clave: string;

  // MEDIUMBLOB admite hasta 16 MB; el servicio la reduce a pocos cientos de KB antes de guardarla.
  @Column({ type: 'mediumblob' })
  contenido: Buffer;

  @CreateDateColumn()
  fecha_creacion: Date;
}
