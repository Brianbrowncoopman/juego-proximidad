import type { DatosAjedrez } from '../modelos/radar-juegos.modelos';

import { normalizarTablero } from './tablero-utilidades';

export function crearDatosInicialesAjedrez(): DatosAjedrez {
  return {
    tablero: [
      'r', 'n', 'b', 'q', 'k', 'b', 'n', 'r',
      'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p',
      '.', '.', '.', '.', '.', '.', '.', '.',
      '.', '.', '.', '.', '.', '.', '.', '.',
      '.', '.', '.', '.', '.', '.', '.', '.',
      '.', '.', '.', '.', '.', '.', '.', '.',
      'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P',
      'R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R',
    ],
    ultimoMovimiento: '',
  };
}

export function procesarJugadaAjedrez(
  datos: DatosAjedrez,
  origen: number,
  destino: number,
  esJugador1: boolean,
): { exito: boolean; tablero?: string[]; reyCapturado?: boolean } {
  const tablero = normalizarTablero(datos.tablero, 64);
  const pieza = tablero[origen];
  const objetivo = tablero[destino];

  if (!pieza || pieza === '.') {
    return { exito: false };
  }

  const esPiezaBlanca = pieza === pieza.toUpperCase();
  if (esJugador1 !== esPiezaBlanca) {
    return { exito: false };
  }

  if (objetivo && objetivo !== '.') {
    const esObjetivoBlanco = objetivo === objetivo.toUpperCase();
    if (esObjetivoBlanco === esPiezaBlanca) {
      return { exito: false };
    }
  }

  if (!esMovimientoAjedrezValido(tablero, origen, destino, pieza, esPiezaBlanca)) {
    return { exito: false };
  }

  let piezaFinal = pieza;
  const filaDestino = Math.floor(destino / 8);
  if (pieza === 'P' && filaDestino === 0) {
    piezaFinal = 'Q';
  } else if (pieza === 'p' && filaDestino === 7) {
    piezaFinal = 'q';
  }

  tablero[destino] = piezaFinal;
  tablero[origen] = '.';

  return {
    exito: true,
    tablero,
    reyCapturado: objetivo === 'k' || objetivo === 'K',
  };
}

function esMovimientoAjedrezValido(
  tablero: string[],
  origen: number,
  destino: number,
  pieza: string,
  esBlanca: boolean,
): boolean {
  const f1 = Math.floor(origen / 8);
  const c1 = origen % 8;
  const f2 = Math.floor(destino / 8);
  const c2 = destino % 8;
  const df = f2 - f1;
  const dc = c2 - c1;
  const absF = Math.abs(df);
  const absC = Math.abs(dc);
  const tipo = pieza.toUpperCase();
  const objetivo = tablero[destino];
  const hayObjetivo = Boolean(objetivo) && objetivo !== '.';

  switch (tipo) {
    case 'P': {
      const dir = esBlanca ? -1 : 1;
      const filaInicial = esBlanca ? 6 : 1;
      if (dc === 0 && !hayObjetivo) {
        if (df === dir) {
          return true;
        }
        const casillaIntermedia = tablero[(f1 + dir) * 8 + c1];
        if (f1 === filaInicial && df === 2 * dir && casillaIntermedia === '.') {
          return true;
        }
      }
      if (absC === 1 && df === dir && hayObjetivo) {
        return true;
      }
      return false;
    }
    case 'R':
      return (df === 0 || dc === 0) && caminoLibreAjedrez(tablero, f1, c1, f2, c2);
    case 'B':
      return absF === absC && caminoLibreAjedrez(tablero, f1, c1, f2, c2);
    case 'Q':
      return (
        (df === 0 || dc === 0 || absF === absC) &&
        caminoLibreAjedrez(tablero, f1, c1, f2, c2)
      );
    case 'N':
      return (absF === 2 && absC === 1) || (absF === 1 && absC === 2);
    case 'K':
      return absF <= 1 && absC <= 1;
    default:
      return false;
  }
}

function caminoLibreAjedrez(
  tablero: string[],
  f1: number,
  c1: number,
  f2: number,
  c2: number,
): boolean {
  const pasoF = Math.sign(f2 - f1);
  const pasoC = Math.sign(c2 - c1);
  let fActual = f1 + pasoF;
  let cActual = c1 + pasoC;

  while (fActual !== f2 || cActual !== c2) {
    if (tablero[fActual * 8 + cActual] !== '.') {
      return false;
    }
    fActual += pasoF;
    cActual += pasoC;
  }
  return true;
}