import type { DatosPiedraPapelTijera } from '../modelos/radar-juegos.modelos';

export function crearDatosInicialesPpt(): DatosPiedraPapelTijera {
  return {
    rondaActual: 1,
    eleccionJugador1: '',
    eleccionJugador2: '',
    puntosRondaJugador1: 0,
    puntosRondaJugador2: 0,
    ultimaJugadaJugador1: '',
    ultimaJugadaJugador2: '',
    ultimoResultadoRonda: '',
  };
}

export function resolverRondaPpt(
  eleccion1: string,
  eleccion2: string,
): 'jugador1' | 'jugador2' | 'empate' {
  if (eleccion1 === eleccion2) {
    return 'empate';
  }
  const ganaJugador1 =
    (eleccion1 === 'piedra' && eleccion2 === 'tijera') ||
    (eleccion1 === 'papel' && eleccion2 === 'piedra') ||
    (eleccion1 === 'tijera' && eleccion2 === 'papel');
  return ganaJugador1 ? 'jugador1' : 'jugador2';
}

export function obtenerIconoPpt(jugada?: string): string {
  switch (jugada) {
    case 'piedra':
      return '🪨';
    case 'papel':
      return '📄';
    case 'tijera':
      return '✂️';
    default:
      return '❓';
  }
}