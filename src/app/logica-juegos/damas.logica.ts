import type { DatosDamas } from '../modelos/radar-juegos.modelos';

import { normalizarTablero } from './tablero-utilidades';

export interface SecuenciaCapturaDamas {
  origen: number;
  esDama: boolean;
  pasos: { destino: number; capturada: number }[];
}

export interface ResultadoMovimientoDamas {
  exito: boolean;
  mensajeError?: string;
  tablero?: string[];
  capturas1?: number;
  capturas2?: number;
  fichaObligadaSiguiente?: number | null;
  mensajeRegla?: string;
  juegoTerminado?: boolean;
  ganoJugadorActual?: boolean;
}

export function crearDatosInicialesDamas(): DatosDamas {
  const tableroDamas = Array(64).fill('.') as string[];
  for (let fila = 0; fila < 8; fila++) {
    for (let col = 0; col < 8; col++) {
      if ((fila + col) % 2 === 1) {
        if (fila < 3) {
          tableroDamas[fila * 8 + col] = 'n';
        } else if (fila > 4) {
          tableroDamas[fila * 8 + col] = 'b';
        }
      }
    }
  }
  return {
    tablero: tableroDamas,
    fichasCapturadasJugador1: 0,
    fichasCapturadasJugador2: 0,
    fichaObligadaCadena: null,
    mensajeRegla: '',
  };
}

export function obtenerReglasDamasActuales(
  tableroCrudo: unknown,
  esJugador1: boolean,
  fichaObligadaCadena?: number | null,
): {
  hayCapturaObligatoria: boolean;
  secuenciasValidas: SecuenciaCapturaDamas[];
  mensajeGuia: string;
} {
  const tablero = normalizarTablero(tableroCrudo, 64);
  const secuenciasValidas = calcularCapturasOptimasDamas(
    tablero,
    esJugador1,
    fichaObligadaCadena ?? null,
  );

  if (secuenciasValidas.length > 0) {
    const maxCapturas = secuenciasValidas[0].pasos.length;
    const mensajeGuia =
      fichaObligadaCadena !== null && fichaObligadaCadena !== undefined
        ? `🔥 ¡Captura múltiple obligatoria! Continúa el trazo con la misma pieza (${maxCapturas} restante${maxCapturas > 1 ? 's' : ''}).`
        : `⚠️ Captura obligatoria (Ley de la mayoría: debes comer ${maxCapturas} ficha${maxCapturas > 1 ? 's' : ''}).`;
    return {
      hayCapturaObligatoria: true,
      secuenciasValidas,
      mensajeGuia,
    };
  }

  return {
    hayCapturaObligatoria: false,
    secuenciasValidas: [],
    mensajeGuia: '',
  };
}

export function procesarJugadaDamas(
  datos: DatosDamas,
  origen: number,
  destino: number,
  esJugador1: boolean,
): ResultadoMovimientoDamas {
  const tablero = normalizarTablero(datos.tablero, 64);
  const pieza = tablero[origen];

  if (!esFichaDelJugadorDamas(pieza, esJugador1) || tablero[destino] !== '.') {
    return { exito: false };
  }

  const { hayCapturaObligatoria, secuenciasValidas } = obtenerReglasDamasActuales(
    tablero,
    esJugador1,
    datos.fichaObligadaCadena ?? null,
  );

  let capturas1 = datos.fichasCapturadasJugador1 || 0;
  let capturas2 = datos.fichasCapturadasJugador2 || 0;
  let nuevaFichaObligada: number | null = null;
  let mensajeRegla = '';

  if (hayCapturaObligatoria) {
    const secuenciaElegida = secuenciasValidas.find(
      (seq) => seq.origen === origen && seq.pasos[0].destino === destino,
    );

    if (!secuenciaElegida) {
      const maxComer = secuenciasValidas[0].pasos.length;
      const soloDamas = secuenciasValidas.every((s) => s.esDama);
      const detalle = soloDamas
        ? `¡Captura obligatoria! La Dama tiene prioridad para comer ${maxComer} pieza(s).`
        : `¡Captura obligatoria! Debes ejecutar el trazo que capture ${maxComer} pieza(s).`;
      return { exito: false, mensajeError: detalle };
    }

    const pasoActual = secuenciaElegida.pasos[0];
    tablero[destino] = pieza;
    tablero[origen] = '.';
    tablero[pasoActual.capturada] = '.';

    if (esJugador1) {
      capturas1 += 1;
    } else {
      capturas2 += 1;
    }

    if (secuenciaElegida.pasos.length > 1) {
      nuevaFichaObligada = destino;
      mensajeRegla = '🔥 ¡Captura múltiple! Continúa el trazo con la misma ficha.';
    }
  } else {
    if (!esMovimientoSimpleDamasValido(tablero, origen, destino, pieza, esJugador1)) {
      return { exito: false, mensajeError: 'Movimiento diagonal no permitido.' };
    }

    tablero[destino] = pieza;
    tablero[origen] = '.';
  }

  // Coronación a Dama (👑) al terminar el turno en la última fila
  const filaDestino = Math.floor(destino / 8);
  if (nuevaFichaObligada === null) {
    if (esJugador1 && filaDestino === 0 && tablero[destino] === 'b') {
      tablero[destino] = 'B';
      mensajeRegla = '👑 ¡Coronación! Ahora tu Dama puede volar por todas las diagonales.';
    } else if (!esJugador1 && filaDestino === 7 && tablero[destino] === 'n') {
      tablero[destino] = 'N';
      mensajeRegla = '👑 ¡Coronación! Ahora tu Dama puede volar por todas las diagonales.';
    }
  }

  if (nuevaFichaObligada !== null) {
    return {
      exito: true,
      tablero,
      capturas1,
      capturas2,
      fichaObligadaSiguiente: nuevaFichaObligada,
      mensajeRegla,
      juegoTerminado: false,
    };
  }

  const esRivalJugador1 = !esJugador1;
  const rivalTieneFichas = tablero.some((c) => esFichaDelJugadorDamas(c, esRivalJugador1));
  const rivalTieneMovimientos =
    rivalTieneFichas && tieneAlgunMovimientoLegalDamas(tablero, esRivalJugador1);

  return {
    exito: true,
    tablero,
    capturas1,
    capturas2,
    fichaObligadaSiguiente: null,
    mensajeRegla,
    juegoTerminado: !rivalTieneFichas || !rivalTieneMovimientos,
    ganoJugadorActual: !rivalTieneFichas || !rivalTieneMovimientos,
  };
}

function esFichaDelJugadorDamas(pieza: string, esJugador1: boolean): boolean {
  if (!pieza || pieza === '.' || pieza === 'X') {
    return false;
  }
  return esJugador1 ? pieza === 'b' || pieza === 'B' : pieza === 'n' || pieza === 'N';
}

function esMovimientoSimpleDamasValido(
  tablero: string[],
  origen: number,
  destino: number,
  pieza: string,
  esJugador1: boolean,
): boolean {
  const f1 = Math.floor(origen / 8);
  const c1 = origen % 8;
  const f2 = Math.floor(destino / 8);
  const c2 = destino % 8;
  const df = f2 - f1;
  const dc = c2 - c1;

  if (Math.abs(df) !== Math.abs(dc) || df === 0) {
    return false;
  }

  const esDama = pieza === 'B' || pieza === 'N';

  if (!esDama) {
    if (Math.abs(df) !== 1) {
      return false;
    }
    if (esJugador1 && df !== -1) {
      return false;
    }
    if (!esJugador1 && df !== 1) {
      return false;
    }
    return tablero[destino] === '.';
  }

  const pasoF = Math.sign(df);
  const pasoC = Math.sign(dc);
  let fActual = f1 + pasoF;
  let cActual = c1 + pasoC;

  while (fActual !== f2 || cActual !== c2) {
    if (tablero[fActual * 8 + cActual] !== '.') {
      return false;
    }
    fActual += pasoF;
    cActual += pasoC;
  }

  return tablero[destino] === '.';
}

function tieneAlgunMovimientoLegalDamas(tablero: string[], esJugador1: boolean): boolean {
  if (calcularCapturasOptimasDamas(tablero, esJugador1, null).length > 0) {
    return true;
  }

  for (let i = 0; i < 64; i++) {
    const pieza = tablero[i];
    if (!esFichaDelJugadorDamas(pieza, esJugador1)) {
      continue;
    }

    const f1 = Math.floor(i / 8);
    const c1 = i % 8;
    const esDama = pieza === 'B' || pieza === 'N';
    const direcciones = esDama
      ? [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ]
      : esJugador1
        ? [
            [-1, -1],
            [-1, 1],
          ]
        : [
            [1, -1],
            [1, 1],
          ];

    for (const [df, dc] of direcciones) {
      const f2 = f1 + df;
      const c2 = c1 + dc;
      if (f2 >= 0 && f2 < 8 && c2 >= 0 && c2 < 8 && tablero[f2 * 8 + c2] === '.') {
        return true;
      }
    }
  }

  return false;
}

function calcularCapturasOptimasDamas(
  tablero: string[],
  esJugador1: boolean,
  fichaObligada: number | null,
): SecuenciaCapturaDamas[] {
  const todasLasSecuencias: SecuenciaCapturaDamas[] = [];

  for (let i = 0; i < 64; i++) {
    if (fichaObligada !== null && i !== fichaObligada) {
      continue;
    }

    const pieza = tablero[i];
    if (!esFichaDelJugadorDamas(pieza, esJugador1)) {
      continue;
    }

    const esDama = pieza === 'B' || pieza === 'N';
    const cadenasPieza = buscarCadenasCapturaRecursivo(tablero, i, pieza, esJugador1);

    for (const pasos of cadenasPieza) {
      if (pasos.length > 0) {
        todasLasSecuencias.push({ origen: i, esDama, pasos });
      }
    }
  }

  if (todasLasSecuencias.length === 0) {
    return [];
  }

  const maxCapturas = Math.max(...todasLasSecuencias.map((s) => s.pasos.length));
  const secuenciasMaximas = todasLasSecuencias.filter((s) => s.pasos.length === maxCapturas);

  const hayDamaConMaximo = secuenciasMaximas.some((s) => s.esDama);
  return hayDamaConMaximo ? secuenciasMaximas.filter((s) => s.esDama) : secuenciasMaximas;
}

function buscarCadenasCapturaRecursivo(
  tablero: string[],
  posActual: number,
  pieza: string,
  esJugador1: boolean,
): { destino: number; capturada: number }[][] {
  const f1 = Math.floor(posActual / 8);
  const c1 = posActual % 8;
  const esDama = pieza === 'B' || pieza === 'N';

  const direcciones = esDama
    ? [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ]
    : esJugador1
      ? [
          [-1, -1],
          [-1, 1],
        ]
      : [
          [1, -1],
          [1, 1],
        ];

  const resultados: { destino: number; capturada: number }[][] = [];

  for (const [df, dc] of direcciones) {
    if (!esDama) {
      const fRival = f1 + df;
      const cRival = c1 + dc;
      const fDest = f1 + 2 * df;
      const cDest = c1 + 2 * dc;

      if (fDest >= 0 && fDest < 8 && cDest >= 0 && cDest < 8) {
        const idxRival = fRival * 8 + cRival;
        const idxDest = fDest * 8 + cDest;

        if (
          esFichaDelJugadorDamas(tablero[idxRival], !esJugador1) &&
          tablero[idxDest] === '.'
        ) {
          const tableroSimulado = [...tablero];
          tableroSimulado[posActual] = '.';
          tableroSimulado[idxRival] = 'X';
          tableroSimulado[idxDest] = pieza;

          const continuaciones = buscarCadenasCapturaRecursivo(
            tableroSimulado,
            idxDest,
            pieza,
            esJugador1,
          );

          if (continuaciones.length === 0) {
            resultados.push([{ destino: idxDest, capturada: idxRival }]);
          } else {
            for (const sub of continuaciones) {
              resultados.push([{ destino: idxDest, capturada: idxRival }, ...sub]);
            }
          }
        }
      }
    } else {
      let fCur = f1 + df;
      let cCur = c1 + dc;
      let idxRivalEncontrado: number | null = null;

      while (fCur >= 0 && fCur < 8 && cCur >= 0 && cCur < 8) {
        const idxCur = fCur * 8 + cCur;
        const contenido = tablero[idxCur];

        if (idxRivalEncontrado === null) {
          if (contenido === '.') {
            fCur += df;
            cCur += dc;
            continue;
          }
          if (esFichaDelJugadorDamas(contenido, !esJugador1)) {
            idxRivalEncontrado = idxCur;
            fCur += df;
            cCur += dc;
            continue;
          }
          break;
        } else {
          if (contenido !== '.') {
            break;
          }

          const tableroSimulado = [...tablero];
          tableroSimulado[posActual] = '.';
          tableroSimulado[idxRivalEncontrado] = 'X';
          tableroSimulado[idxCur] = pieza;

          const continuaciones = buscarCadenasCapturaRecursivo(
            tableroSimulado,
            idxCur,
            pieza,
            esJugador1,
          );

          if (continuaciones.length === 0) {
            resultados.push([{ destino: idxCur, capturada: idxRivalEncontrado }]);
          } else {
            for (const sub of continuaciones) {
              resultados.push([{ destino: idxCur, capturada: idxRivalEncontrado }, ...sub]);
            }
          }

          fCur += df;
          cCur += dc;
        }
      }
    }
  }

  return resultados;
}