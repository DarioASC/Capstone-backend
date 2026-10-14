import { Injectable, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Empresa } from './empresa.entity';

const RUT_REGEX = /^\d{7,8}-[\dkK]$/;

@Injectable()
export class EmpresasService {
  constructor(
    @InjectRepository(Empresa)
    private empresaRepository: Repository<Empresa>,
  ) {}

  // Copia SOLO los campos permitidos (nunca id, fechas ni lo que venga de más).
  // 400 y no 401: el interceptor del frontend cierra sesión ante cualquier 401.
  private armarCampos(dto: any, parcial: boolean) {
    const campos: Partial<Empresa> = {};
    dto = dto ?? {};

    if (!parcial || dto.nombre !== undefined) {
      const nombre = String(dto.nombre ?? '').trim();
      if (!nombre) throw new BadRequestException('El nombre de la empresa es obligatorio.');
      if (nombre.length > 150) throw new BadRequestException('El nombre no puede superar los 150 caracteres.');
      campos.nombre = nombre;
    }

    if (dto.rut !== undefined) {
      const rut = String(dto.rut ?? '').trim().toUpperCase();
      if (rut === '') {
        campos.rut = null as any;
      } else {
        if (!RUT_REGEX.test(rut)) {
          throw new BadRequestException('El RUT debe tener el formato 12345678-9 (sin puntos y con guion).');
        }
        campos.rut = rut;
      }
    }

    if (dto.direccion !== undefined) {
      const d = String(dto.direccion ?? '').trim();
      if (d.length > 255) throw new BadRequestException('La dirección no puede superar los 255 caracteres.');
      campos.direccion = (d || null) as any;
    }

    if (dto.telefono_contacto !== undefined) {
      const t = String(dto.telefono_contacto ?? '').trim();
      if (t.length > 50) throw new BadRequestException('El teléfono no puede superar los 50 caracteres.');
      campos.telefono_contacto = (t || null) as any;
    }

    return campos;
  }

  private async verificarRutUnico(rut: string | null | undefined, idActual?: number) {
    if (!rut) return;
    const otra = await this.empresaRepository.findOne({ where: { rut } });
    if (otra && otra.id !== idActual) {
      throw new ConflictException('Ya existe una empresa con ese RUT.');
    }
  }

  // Todas (activas e inactivas) con cantidad de usuarios y estructuras.
  async listar() {
    const { entities, raw } = await this.empresaRepository
      .createQueryBuilder('e')
      .leftJoin('e.usuarios', 'u')
      .leftJoin('e.estructuras', 'es')
      .addSelect('COUNT(DISTINCT u.id)', 'cantidad_usuarios')
      .addSelect('COUNT(DISTINCT es.id)', 'cantidad_estructuras')
      .groupBy('e.id')
      .orderBy('e.nombre', 'ASC')
      .getRawAndEntities();

    return entities.map((e, i) => {
      e.cantidad_usuarios = Number(raw[i]?.cantidad_usuarios ?? 0);
      e.cantidad_estructuras = Number(raw[i]?.cantidad_estructuras ?? 0);
      return e;
    });
  }

  // Liviano, para los selectores (solo id y nombre de las activas).
  listarActivas() {
    return this.empresaRepository.find({
      where: { activo: true },
      select: { id: true, nombre: true },
      order: { nombre: 'ASC' },
    });
  }

  async findOne(id: number) {
    const empresa = await this.empresaRepository.findOne({ where: { id } });
    if (!empresa) throw new NotFoundException('Empresa no encontrada.');
    return empresa;
  }

  async crear(dto: any) {
    const campos = this.armarCampos(dto, false);
    await this.verificarRutUnico(campos.rut);
    return this.empresaRepository.save(this.empresaRepository.create(campos));
  }

  async actualizar(id: number, dto: any) {
    const empresa = await this.findOne(id);
    const campos = this.armarCampos(dto, true);
    await this.verificarRutUnico(campos.rut, id);
    Object.assign(empresa, campos);
    if (dto?.activo !== undefined) empresa.activo = !!dto.activo;
    return this.empresaRepository.save(empresa);
  }

  // Baja lógica: no se borra la fila (hay usuarios y estructuras que la referencian).
  async desactivar(id: number) {
    const empresa = await this.findOne(id);
    empresa.activo = false;
    return this.empresaRepository.save(empresa);
  }
}
