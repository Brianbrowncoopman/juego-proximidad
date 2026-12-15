import type { DatosAhorcado } from '../modelos/radar-juegos.modelos';

const BANCO_PALABRAS = [
  { palabra: 'SATELITE', categoria: 'Espacio y Tecnología' },
  { palabra: 'CORDILLERA', categoria: 'Geografía de Chile' },
  { palabra: 'ALGORITMO', categoria: 'Programación' },
  { palabra: 'ASTRONAUTA', categoria: 'Ciencia' },
  { palabra: 'RELAMPAGO', categoria: 'Naturaleza' },
  { palabra: 'SUBMARINO', categoria: 'Vehículos' },
  { palabra: 'LABERINTO', categoria: 'Desafíos' },
  { palabra: 'ORQUESTA', categoria: 'Música' },
];

export function crearDatosInicialesAhorcado(): DatosAhorcado {
  const elegida = BANCO_PALABRAS[Math.floor(Math.random() * BANCO_PALABRAS.length)];
  return {
    palabraSecreta: elegida.palabra,
    categoria: elegida.categoria,
    letrasProbadas: [],
    erroresCometidos: 0,
    maxErrores: 6,
    aciertosJugador1: 0,
    aciertosJugador2: 0,
  };
}