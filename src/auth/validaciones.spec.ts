import { errorEmail, errorNombre, errorPassword, normalizarEmail } from './validaciones';

describe('validaciones de registro y login', () => {
  describe('errorEmail', () => {
    it('acepta correos válidos', () => {
      expect(errorEmail('ana@srife.cl')).toBeNull();
      expect(errorEmail('  Ana.Perez+x@empresa.com.cl ')).toBeNull();
    });
    it.each(['', '   ', 'ana', 'ana@', '@srife.cl', 'ana@srife', 'ana @srife.cl', 'a@b.c', null, undefined, 123, {}])(
      'rechaza %p', (v) => { expect(errorEmail(v as any)).not.toBeNull(); });
    it('rechaza correos de más de 254 caracteres', () => {
      expect(errorEmail('a'.repeat(250) + '@x.cl')).not.toBeNull();
    });
  });

  describe('errorPassword', () => {
    it('acepta una contraseña con letra y número de 8 o más caracteres', () => {
      expect(errorPassword('Clave1234')).toBeNull();
      expect(errorPassword('ClaveE2E-12345')).toBeNull();
    });
    it('rechaza contraseñas cortas, sin número, sin letra o demasiado largas', () => {
      expect(errorPassword('Ab1')).toMatch(/al menos 8/);
      expect(errorPassword('soloLetrasAqui')).toMatch(/letra y un número/);
      expect(errorPassword('12345678')).toMatch(/letra y un número/);
      expect(errorPassword('a1'.repeat(40))).toMatch(/no puede superar/);
    });
    it('rechaza valores que no son texto', () => {
      expect(errorPassword(undefined)).not.toBeNull();
      expect(errorPassword(12345678)).not.toBeNull();
      expect(errorPassword({ $ne: '' })).not.toBeNull();
    });
  });

  describe('errorNombre', () => {
    it('acepta nombres normales, con tildes', () => {
      expect(errorNombre('Darío Sepúlveda')).toBeNull();
    });
    it('rechaza vacío, 1 carácter, solo números o más de 100', () => {
      expect(errorNombre('')).not.toBeNull();
      expect(errorNombre(' a ')).not.toBeNull();
      expect(errorNombre('12345')).toMatch(/letras/);
      expect(errorNombre('a'.repeat(101))).not.toBeNull();
      expect(errorNombre(undefined)).not.toBeNull();
    });
  });

  it('normalizarEmail recorta espacios y pasa a minúsculas', () => {
    expect(normalizarEmail('  Ana@SRIFE.cl ')).toBe('ana@srife.cl');
  });
});
