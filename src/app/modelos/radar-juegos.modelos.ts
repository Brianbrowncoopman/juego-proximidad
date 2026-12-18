// Tipos de minijuegos disponibles en la aplicación (6 juegos en total)
export type TipoMinijuego =
  | 'gato'
  | 'piedra_papel_tijera'
  | 'memoria'
  | 'ahorcado'
  | 'damas'
  | 'ajedrez';

// Estados posibles de un usuario dentro del radar
export type EstadoJugador = 'disponible' | 'en_partida' | 'fantasma';

// Estados posibles del ciclo de vida de una partida
export type EstadoPartida = 'invitacion' | 'en_curso' | 'finalizada' | 'cancelada';

// Interfaz para el perfil del usuario y su puntaje acumulado en el Ranking
export interface PerfilJugador {
  idUsuario: string;
  nombreJugador: string;
  puntosTotales: number;
  partidasGanadas: number;
  partidasJugadas: number;
  fechaRegistro: number;
}

// Interfaz para la ubicación en tiempo real almacenada en Firebase
export interface UbicacionJugador {
  idUsuario: string;
  nombreJugador: string;
  latitud: number;
  longitud: number;
  geohash: string;
  estado: EstadoJugador;
  ultimaActualizacion: number;
}

// Interfaz enriquecida para mostrar jugadores cercanos en la pantalla del Radar
export interface JugadorCercano extends UbicacionJugador {
  distanciaMetros: number;
  dentroDeRadioJuego: boolean;
}

// Interfaz para los mensajes rápidos predefinidos dentro de una partida (sin chat libre)
export interface MensajeRapidoPartida {
  idMensaje: string;
  idEmisor: string;
  nombreEmisor: string;
  textoPredefinido: string;
  fechaEnvio: number;
}

// Interfaz principal para gestionar el estado sincronizado de cualquiera de los 6 minijuegos
export interface PartidaMinijuego {
  idPartida: string;
  tipoJuego: TipoMinijuego;
  estado: EstadoPartida;
  idJugador1: string;
  nombreJugador1: string;
  idJugador2: string;
  nombreJugador2: string;
  turnoActual: string;
  idGanador: string | null;
  puntosEnJuego: number;
  datosJuego:
    | DatosGato
    | DatosPiedraPapelTijera
    | DatosMemoria
    | DatosAhorcado
    | DatosDamas
    | DatosAjedrez;
  mensajesRapidos?: Record<string, MensajeRapidoPartida>;
  fechaCreacion: number;
}

// 1. Gato (Tres en Raya)
export interface DatosGato {
  tablero: string[];
  simboloJugador1: 'X';
  simboloJugador2: 'O';
}

// 2. Piedra, Papel o Tijera (Mejor de 3)
export interface DatosPiedraPapelTijera {
  rondaActual: number;
  eleccionJugador1: string;
  eleccionJugador2: string;
  puntosRondaJugador1: number;
  puntosRondaJugador2: number;
  ultimaJugadaJugador1?: string;
  ultimaJugadaJugador2?: string;
  ultimoResultadoRonda?: 'jugador1' | 'jugador2' | 'empate' | '';
}

// 3. Memoria Rápida (6 pares)
export interface DatosMemoria {
  cartas: string[];
  cartasDescubiertas: number[];
  cartasVolteadasTurno: number[];
  paresJugador1: number;
  paresJugador2: number;
}

// 4. Ahorcado Cooperativo/Competitivo por Turnos
export interface DatosAhorcado {
  palabraSecreta: string;
  categoria: string;
  letrasProbadas: string[];
  erroresCometidos: number;
  maxErrores: number;
  aciertosJugador1: number;
  aciertosJugador2: number;
}

// 5. Damas Españolas (Tablero 8x8 = 64 casillas)
// Valores en tablero: '.' (vacía), 'b' (ficha blanca J1), 'B' (dama blanca J1), 'n' (ficha negra J2), 'N' (dama negra J2)
export interface DatosDamas {
  tablero: string[];
  fichasCapturadasJugador1: number;
  fichasCapturadasJugador2: number;
  fichaObligadaCadena?: number | null;
  mensajeRegla?: string;
}

// 6. Ajedrez Relámpago (Tablero 8x8 = 64 casillas)
// Blancas (J1) en mayúsculas: 'R','N','B','Q','K','P' | Negras (J2) en minúsculas: 'r','n','b','q','k','p' | '' vacía
export interface DatosAjedrez {
  tablero: string[];
  ultimoMovimiento: string;
}

// Lista constante de mensajes rápidos permitidos durante una partida
export const MENSAJES_RAPIDOS_DISPONIBLES: string[] = [
  '¡Hola! ¿Listo para jugar?',
  '¡Buena jugada!',
  '¡Estuvo muy cerca!',
  '¡Jajaja, qué suerte!',
  '¡Te voy a ganar!',
  '¡Bien jugado, buen duelo!',
  '¿Jugamos la revancha?',
];