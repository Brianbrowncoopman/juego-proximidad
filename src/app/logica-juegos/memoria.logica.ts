import type { DatosMemoria } from '../modelos/radar-juegos.modelos';

export function crearDatosInicialesMemoria(): DatosMemoria {
  const iconosBase = ['🚀', '🔥', '⚡', '🎯', '💎', '🏆'];
  const mazoMezclado = [...iconosBase, ...iconosBase].sort(() => Math.random() - 0.5);
  return {
    cartas: mazoMezclado,
    cartasDescubiertas: [],
    cartasVolteadasTurno: [],
    paresJugador1: 0,
    paresJugador2: 0,
  };
}