import type { DatosGato } from '../modelos/radar-juegos.modelos';

export function crearDatosInicialesGato(): DatosGato {
  return {
    tablero: Array(9).fill('.') as string[],
    simboloJugador1: 'X',
    simboloJugador2: 'O',
  };
}

export function verificarGanadorGato(tablero: string[]): string | null {
  const lineas = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const [a, b, c] of lineas) {
    if (tablero[a] !== '.' && tablero[a] === tablero[b] && tablero[a] === tablero[c]) {
      return tablero[a];
    }
  }
  return null;
}