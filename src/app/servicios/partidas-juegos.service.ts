import { Injectable, inject, signal } from '@angular/core';
import { Database, get, onValue, push, ref, set, update } from '@angular/fire/database';

import type {
  DatosAhorcado,
  DatosAjedrez,
  DatosDamas,
  DatosGato,
  DatosMemoria,
  DatosPiedraPapelTijera,
  JugadorCercano,
  MensajeRapidoPartida,
  PartidaMinijuego,
  PerfilJugador,
  TipoMinijuego,
} from '../modelos/radar-juegos.modelos';

import { AutenticacionRankingService } from './autenticacion-ranking.service';
import { RadarProximidadService } from './radar-proximidad.service';

@Injectable({
  providedIn: 'root',
})
export class PartidasJuegosService {
  private baseDatos = inject(Database);
  private servicioAuthRanking = inject(AutenticacionRankingService);
  private servicioRadar = inject(RadarProximidadService);

  public partidaActiva = signal<PartidaMinijuego | null>(null);
  private cancelarEscuchaPartida: (() => void) | null = null;

  public escucharInvitacionesParaMi(miIdUsuario: string): void {
    const referenciaPartidas = ref(this.baseDatos, 'partidas');

    onValue(referenciaPartidas, (instantanea) => {
      const actual = this.partidaActiva();
      if (actual && (actual.estado === 'en_curso' || actual.estado === 'invitacion')) {
        return;
      }

      instantanea.forEach((hijo) => {
        const partida = hijo.val() as PartidaMinijuego;
        if (partida.idJugador2 === miIdUsuario && partida.estado === 'invitacion') {
          this.suscribirseAPartida(partida.idPartida);
        }
      });
    });
  }

  public async enviarReto(
    anfitrion: PerfilJugador,
    rival: JugadorCercano,
    tipoJuego: TipoMinijuego,
  ): Promise<string> {
    if (!rival.dentroDeRadioJuego) {
      throw new Error(
        `El jugador ${rival.nombreJugador} está a ${rival.distanciaMetros}m, fuera del radio permitido (${this.servicioRadar.radioJuegoMetros()}m).`,
      );
    }

    const referenciaListaPartidas = ref(this.baseDatos, 'partidas');
    const nuevaReferencia = push(referenciaListaPartidas);
    const idPartida = nuevaReferencia.key!;

    const datosIniciales = this.crearDatosInicialesJuego(tipoJuego);
    const puntosPartida = tipoJuego === 'ajedrez' || tipoJuego === 'damas' ? 150 : 100;

    const nuevaPartida: PartidaMinijuego = {
      idPartida,
      tipoJuego,
      estado: 'invitacion',
      idJugador1: anfitrion.idUsuario,
      nombreJugador1: anfitrion.nombreJugador,
      idJugador2: rival.idUsuario,
      nombreJugador2: rival.nombreJugador,
      turnoActual: anfitrion.idUsuario,
      idGanador: null,
      puntosEnJuego: puntosPartida,
      datosJuego: datosIniciales,
      fechaCreacion: Date.now(),
    };

    await set(nuevaReferencia, nuevaPartida);
    await this.servicioRadar.actualizarEstadoJugador(anfitrion.idUsuario, 'en_partida');
    this.suscribirseAPartida(idPartida);

    return idPartida;
  }

  public async aceptarReto(idPartida: string, miIdUsuario: string): Promise<void> {
    const referenciaPartida = ref(this.baseDatos, `partidas/${idPartida}`);
    await update(referenciaPartida, { estado: 'en_curso' });
    await this.servicioRadar.actualizarEstadoJugador(miIdUsuario, 'en_partida');
    this.suscribirseAPartida(idPartida);
  }

  public async cancelarOAbandonarPartida(idPartida: string, miIdUsuario: string): Promise<void> {
    const referenciaPartida = ref(this.baseDatos, `partidas/${idPartida}`);
    await update(referenciaPartida, { estado: 'cancelada' });
    await this.servicioRadar.actualizarEstadoJugador(miIdUsuario, 'disponible');
    this.limpiarPartidaLocal();
  }

  public async salirDePartidaFinalizada(miIdUsuario: string): Promise<void> {
    await this.servicioRadar.actualizarEstadoJugador(miIdUsuario, 'disponible');
    this.limpiarPartidaLocal();
  }

  public suscribirseAPartida(idPartida: string): void {
    if (this.cancelarEscuchaPartida) {
      this.cancelarEscuchaPartida();
    }

    const referenciaPartida = ref(this.baseDatos, `partidas/${idPartida}`);
    this.cancelarEscuchaPartida = onValue(referenciaPartida, (instantanea) => {
      if (instantanea.exists()) {
        const datosPartida = instantanea.val() as PartidaMinijuego;
        this.partidaActiva.set(datosPartida);

        if (datosPartida.estado === 'cancelada') {
          const miId = this.servicioAuthRanking.jugadorActual()?.idUsuario;
          if (miId) {
            void this.servicioRadar.actualizarEstadoJugador(miId, 'disponible');
          }
          setTimeout(() => this.limpiarPartidaLocal(), 1500);
        }
      }
    });
  }

  public async enviarMensajeRapido(
    idPartida: string,
    emisor: PerfilJugador,
    textoPredefinido: string,
  ): Promise<void> {
    const referenciaMensajes = ref(this.baseDatos, `partidas/${idPartida}/mensajesRapidos`);
    const nuevoMensajeRef = push(referenciaMensajes);

    const mensaje: MensajeRapidoPartida = {
      idMensaje: nuevoMensajeRef.key!,
      idEmisor: emisor.idUsuario,
      nombreEmisor: emisor.nombreJugador,
      textoPredefinido,
      fechaEnvio: Date.now(),
    };

    await set(nuevoMensajeRef, mensaje);
  }

  // Utilidad para reconstruir un tablero de 64 casillas desde Firebase sin pérdida de índices
  private normalizarTablero64(tableroCrudo: unknown): string[] {
    const resultado = Array(64).fill('.') as string[];
    if (Array.isArray(tableroCrudo)) {
      for (let i = 0; i < 64; i++) {
        resultado[i] = tableroCrudo[i] || '.';
      }
    } else if (tableroCrudo && typeof tableroCrudo === 'object') {
      const mapa = tableroCrudo as Record<string, string>;
      for (let i = 0; i < 64; i++) {
        resultado[i] = mapa[String(i)] || '.';
      }
    }
    return resultado;
  }

  // ============================================================================
  // 1. GATO (TRES EN RAYA)
  // ============================================================================
  public async jugarMovimientoGato(
    partida: PartidaMinijuego,
    indiceCasilla: number,
    miIdUsuario: string,
  ): Promise<void> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return;
    }

    const datos = partida.datosJuego as DatosGato;
    const tableroActual = Array(9).fill('.') as string[];
    if (datos.tablero) {
      for (let i = 0; i < 9; i++) {
        tableroActual[i] = datos.tablero[i] || '.';
      }
    }

    if (tableroActual[indiceCasilla] !== '.') {
      return;
    }

    tableroActual[indiceCasilla] = miIdUsuario === partida.idJugador1 ? 'X' : 'O';

    const simboloGanador = this.verificarGanadorGato(tableroActual);
    const tableroLleno = tableroActual.every((celda) => celda !== '.');
    const siguienteTurno =
      miIdUsuario === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;
    const referenciaPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);

    if (simboloGanador) {
      const idGanador = simboloGanador === 'X' ? partida.idJugador1 : partida.idJugador2;
      await update(referenciaPartida, {
        'datosJuego/tablero': tableroActual,
        estado: 'finalizada',
        idGanador,
      });
      await this.otorgarPuntosFinales(partida, idGanador);
    } else if (tableroLleno) {
      await update(referenciaPartida, {
        'datosJuego/tablero': tableroActual,
        estado: 'finalizada',
        idGanador: 'empate',
      });
      await this.otorgarPuntosFinales(partida, 'empate');
    } else {
      await update(referenciaPartida, {
        'datosJuego/tablero': tableroActual,
        turnoActual: siguienteTurno,
      });
    }
  }

  private verificarGanadorGato(tablero: string[]): string | null {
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

  // ============================================================================
  // 2. PIEDRA, PAPEL O TIJERA
  // ============================================================================
  public async elegirJugadaPiedraPapelTijera(
    partida: PartidaMinijuego,
    eleccion: 'piedra' | 'papel' | 'tijera',
    miIdUsuario: string,
  ): Promise<void> {
    if (partida.estado !== 'en_curso') {
      return;
    }

    const referenciaPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    const instantanea = await get(referenciaPartida);
    if (!instantanea.exists()) {
      return;
    }

    const partidaActualizada = instantanea.val() as PartidaMinijuego;
    const datos = partidaActualizada.datosJuego as DatosPiedraPapelTijera;

    const esJugador1 = miIdUsuario === partidaActualizada.idJugador1;
    const eleccion1 = esJugador1 ? eleccion : datos.eleccionJugador1;
    const eleccion2 = !esJugador1 ? eleccion : datos.eleccionJugador2;

    if (!eleccion1 || !eleccion2) {
      await update(referenciaPartida, {
        'datosJuego/eleccionJugador1': eleccion1,
        'datosJuego/eleccionJugador2': eleccion2,
      });
      return;
    }

    let puntos1 = datos.puntosRondaJugador1;
    let puntos2 = datos.puntosRondaJugador2;

    if (eleccion1 !== eleccion2) {
      const ganaJugador1 =
        (eleccion1 === 'piedra' && eleccion2 === 'tijera') ||
        (eleccion1 === 'papel' && eleccion2 === 'piedra') ||
        (eleccion1 === 'tijera' && eleccion2 === 'papel');
      if (ganaJugador1) {
        puntos1 += 1;
      } else {
        puntos2 += 1;
      }
    }

    const hayCampeon = puntos1 === 2 || puntos2 === 2 || datos.rondaActual >= 3;

    if (hayCampeon) {
      let idGanador = 'empate';
      if (puntos1 > puntos2) {
        idGanador = partidaActualizada.idJugador1;
      } else if (puntos2 > puntos1) {
        idGanador = partidaActualizada.idJugador2;
      }

      await update(referenciaPartida, {
        estado: 'finalizada',
        idGanador,
        'datosJuego/puntosRondaJugador1': puntos1,
        'datosJuego/puntosRondaJugador2': puntos2,
        'datosJuego/eleccionJugador1': '',
        'datosJuego/eleccionJugador2': '',
      });
      await this.otorgarPuntosFinales(partidaActualizada, idGanador);
    } else {
      await update(referenciaPartida, {
        'datosJuego/rondaActual': datos.rondaActual + 1,
        'datosJuego/puntosRondaJugador1': puntos1,
        'datosJuego/puntosRondaJugador2': puntos2,
        'datosJuego/eleccionJugador1': '',
        'datosJuego/eleccionJugador2': '',
      });
    }
  }

  // ============================================================================
  // 3. MEMORIA RÁPIDA
  // ============================================================================
  public async voltearCartaMemoria(
    partida: PartidaMinijuego,
    indiceCarta: number,
    miIdUsuario: string,
  ): Promise<void> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return;
    }

    const datos = partida.datosJuego as DatosMemoria;
    const descubiertas = datos.cartasDescubiertas || [];
    const volteadas = datos.cartasVolteadasTurno || [];

    if (
      descubiertas.includes(indiceCarta) ||
      volteadas.includes(indiceCarta) ||
      volteadas.length >= 2
    ) {
      return;
    }

    const nuevasVolteadas = [...volteadas, indiceCarta];
    const referenciaPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);

    if (nuevasVolteadas.length === 1) {
      await update(referenciaPartida, { 'datosJuego/cartasVolteadasTurno': nuevasVolteadas });
      return;
    }

    await update(referenciaPartida, { 'datosJuego/cartasVolteadasTurno': nuevasVolteadas });

    const [idx1, idx2] = nuevasVolteadas;
    const esPar = datos.cartas[idx1] === datos.cartas[idx2];

    setTimeout(() => {
      void (async () => {
        if (esPar) {
          const nuevasDescubiertas = [...descubiertas, idx1, idx2];
          const esJugador1 = miIdUsuario === partida.idJugador1;
          const pares1 = (datos.paresJugador1 || 0) + (esJugador1 ? 1 : 0);
          const pares2 = (datos.paresJugador2 || 0) + (!esJugador1 ? 1 : 0);

          if (nuevasDescubiertas.length >= datos.cartas.length) {
            let idGanador = 'empate';
            if (pares1 > pares2) {
              idGanador = partida.idJugador1;
            } else if (pares2 > pares1) {
              idGanador = partida.idJugador2;
            }

            await update(referenciaPartida, {
              estado: 'finalizada',
              idGanador,
              'datosJuego/cartasDescubiertas': nuevasDescubiertas,
              'datosJuego/cartasVolteadasTurno': [],
              'datosJuego/paresJugador1': pares1,
              'datosJuego/paresJugador2': pares2,
            });
            await this.otorgarPuntosFinales(partida, idGanador);
          } else {
            await update(referenciaPartida, {
              'datosJuego/cartasDescubiertas': nuevasDescubiertas,
              'datosJuego/cartasVolteadasTurno': [],
              'datosJuego/paresJugador1': pares1,
              'datosJuego/paresJugador2': pares2,
            });
          }
        } else {
          const siguienteTurno =
            miIdUsuario === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;
          await update(referenciaPartida, {
            'datosJuego/cartasVolteadasTurno': [],
            turnoActual: siguienteTurno,
          });
        }
      })();
    }, 1000);
  }

  // ============================================================================
  // 4. AHORCADO POR TURNOS
  // ============================================================================
  public async probarLetraAhorcado(
    partida: PartidaMinijuego,
    letra: string,
    miIdUsuario: string,
  ): Promise<void> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return;
    }

    const datos = partida.datosJuego as DatosAhorcado;
    const letraMayus = letra.toUpperCase();
    const probadas = datos.letrasProbadas || [];

    if (probadas.includes(letraMayus)) {
      return;
    }

    const nuevasProbadas = [...probadas, letraMayus];
    const palabra = datos.palabraSecreta.toUpperCase();
    const acierto = palabra.includes(letraMayus);

    const esJugador1 = miIdUsuario === partida.idJugador1;
    const aciertos1 = (datos.aciertosJugador1 || 0) + (acierto && esJugador1 ? 1 : 0);
    const aciertos2 = (datos.aciertosJugador2 || 0) + (acierto && !esJugador1 ? 1 : 0);
    const nuevosErrores = (datos.erroresCometidos || 0) + (acierto ? 0 : 1);

    const palabraCompleta = palabra.split('').every((char) => nuevasProbadas.includes(char));
    const ahorcadoCompleto = nuevosErrores >= datos.maxErrores;

    const referenciaPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    const siguienteTurno =
      miIdUsuario === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;

    if (palabraCompleta) {
      let idGanador = miIdUsuario;
      if (aciertos1 > aciertos2) {
        idGanador = partida.idJugador1;
      } else if (aciertos2 > aciertos1) {
        idGanador = partida.idJugador2;
      }

      await update(referenciaPartida, {
        estado: 'finalizada',
        idGanador,
        'datosJuego/letrasProbadas': nuevasProbadas,
        'datosJuego/aciertosJugador1': aciertos1,
        'datosJuego/aciertosJugador2': aciertos2,
      });
      await this.otorgarPuntosFinales(partida, idGanador);
    } else if (ahorcadoCompleto) {
      const idGanador =
        miIdUsuario === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;

      await update(referenciaPartida, {
        estado: 'finalizada',
        idGanador,
        'datosJuego/letrasProbadas': nuevasProbadas,
        'datosJuego/erroresCometidos': nuevosErrores,
      });
      await this.otorgarPuntosFinales(partida, idGanador);
    } else {
      await update(referenciaPartida, {
        'datosJuego/letrasProbadas': nuevasProbadas,
        'datosJuego/erroresCometidos': nuevosErrores,
        'datosJuego/aciertosJugador1': aciertos1,
        'datosJuego/aciertosJugador2': aciertos2,
        turnoActual: acierto ? miIdUsuario : siguienteTurno,
      });
    }
  }

  // ============================================================================
  // 5. DAMAS CLÁSICAS (8x8)
  // ============================================================================
  public async moverFichaDamas(
    partida: PartidaMinijuego,
    origen: number,
    destino: number,
    miIdUsuario: string,
  ): Promise<boolean> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return false;
    }

    const datos = partida.datosJuego as DatosDamas;
    const tablero = this.normalizarTablero64(datos.tablero);
    const pieza = tablero[origen];
    const esJugador1 = miIdUsuario === partida.idJugador1;

    if (!pieza || pieza === '.') {
      return false;
    }
    if (esJugador1 && pieza !== 'b' && pieza !== 'B') {
      return false;
    }
    if (!esJugador1 && pieza !== 'n' && pieza !== 'N') {
      return false;
    }
    // Verificamos que la casilla destino esté vacía ('.')
    if (tablero[destino] !== '.') {
      return false;
    }

    const filaOrigen = Math.floor(origen / 8);
    const colOrigen = origen % 8;
    const filaDestino = Math.floor(destino / 8);
    const colDestino = destino % 8;

    const difFila = filaDestino - filaOrigen;
    const difCol = Math.abs(colDestino - colOrigen);
    const esDama = pieza === 'B' || pieza === 'N';

    if (!esDama) {
      if (esJugador1 && difFila > 0) {
        return false;
      }
      if (!esJugador1 && difFila < 0) {
        return false;
      }
    }

    let capturas1 = datos.fichasCapturadasJugador1 || 0;
    let capturas2 = datos.fichasCapturadasJugador2 || 0;
    let movimientoValido = false;

    if (Math.abs(difFila) === 1 && difCol === 1) {
      tablero[destino] = pieza;
      tablero[origen] = '.';
      movimientoValido = true;
    } else if (Math.abs(difFila) === 2 && difCol === 2) {
      const filaMedia = (filaOrigen + filaDestino) / 2;
      const colMedia = (colOrigen + colDestino) / 2;
      const indiceMedio = filaMedia * 8 + colMedia;
      const piezaMedia = tablero[indiceMedio];

      const esRival = esJugador1
        ? piezaMedia === 'n' || piezaMedia === 'N'
        : piezaMedia === 'b' || piezaMedia === 'B';

      if (esRival) {
        tablero[destino] = pieza;
        tablero[origen] = '.';
        tablero[indiceMedio] = '.';
        if (esJugador1) {
          capturas1 += 1;
        } else {
          capturas2 += 1;
        }
        movimientoValido = true;
      }
    }

    if (!movimientoValido) {
      return false;
    }

    if (esJugador1 && filaDestino === 0 && tablero[destino] === 'b') {
      tablero[destino] = 'B';
    } else if (!esJugador1 && filaDestino === 7 && tablero[destino] === 'n') {
      tablero[destino] = 'N';
    }

    const quedanBlancas = tablero.some((c) => c === 'b' || c === 'B');
    const quedanNegras = tablero.some((c) => c === 'n' || c === 'N');

    const referenciaPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    const siguienteTurno = esJugador1 ? partida.idJugador2 : partida.idJugador1;

    if (!quedanBlancas || !quedanNegras) {
      const idGanador = !quedanNegras ? partida.idJugador1 : partida.idJugador2;
      await update(referenciaPartida, {
        estado: 'finalizada',
        idGanador,
        'datosJuego/tablero': tablero,
        'datosJuego/fichasCapturadasJugador1': capturas1,
        'datosJuego/fichasCapturadasJugador2': capturas2,
      });
      await this.otorgarPuntosFinales(partida, idGanador);
    } else {
      await update(referenciaPartida, {
        'datosJuego/tablero': tablero,
        'datosJuego/fichasCapturadasJugador1': capturas1,
        'datosJuego/fichasCapturadasJugador2': capturas2,
        turnoActual: siguienteTurno,
      });
    }

    return true;
  }

  // ============================================================================
  // 6. AJEDREZ RELÁMPAGO (8x8)
  // ============================================================================
  public async moverPiezaAjedrez(
    partida: PartidaMinijuego,
    origen: number,
    destino: number,
    miIdUsuario: string,
  ): Promise<boolean> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return false;
    }

    const datos = partida.datosJuego as DatosAjedrez;
    const tablero = this.normalizarTablero64(datos.tablero);
    const pieza = tablero[origen];
    const objetivo = tablero[destino];
    const esJugador1 = miIdUsuario === partida.idJugador1;

    if (!pieza || pieza === '.') {
      return false;
    }

    const esPiezaBlanca = pieza === pieza.toUpperCase();
    if (esJugador1 !== esPiezaBlanca) {
      return false;
    }

    if (objetivo && objetivo !== '.') {
      const esObjetivoBlanco = objetivo === objetivo.toUpperCase();
      if (esObjetivoBlanco === esPiezaBlanca) {
        return false;
      }
    }

    if (!this.esMovimientoAjedrezValido(tablero, origen, destino, pieza, esPiezaBlanca)) {
      return false;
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

    const reyCapturado = objetivo === 'k' || objetivo === 'K';
    const referenciaPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    const siguienteTurno = esJugador1 ? partida.idJugador2 : partida.idJugador1;

    if (reyCapturado) {
      await update(referenciaPartida, {
        estado: 'finalizada',
        idGanador: miIdUsuario,
        'datosJuego/tablero': tablero,
        'datosJuego/ultimoMovimiento': `${origen}-${destino}`,
      });
      await this.otorgarPuntosFinales(partida, miIdUsuario);
    } else {
      await update(referenciaPartida, {
        'datosJuego/tablero': tablero,
        'datosJuego/ultimoMovimiento': `${origen}-${destino}`,
        turnoActual: siguienteTurno,
      });
    }

    return true;
  }

  private esMovimientoAjedrezValido(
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
        return (df === 0 || dc === 0) && this.caminoLibreAjedrez(tablero, f1, c1, f2, c2);
      case 'B':
        return absF === absC && this.caminoLibreAjedrez(tablero, f1, c1, f2, c2);
      case 'Q':
        return (
          (df === 0 || dc === 0 || absF === absC) &&
          this.caminoLibreAjedrez(tablero, f1, c1, f2, c2)
        );
      case 'N':
        return (absF === 2 && absC === 1) || (absF === 1 && absC === 2);
      case 'K':
        return absF <= 1 && absC <= 1;
      default:
        return false;
    }
  }

  private caminoLibreAjedrez(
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

  // ============================================================================
  // PUNTUACIÓN E INICIALIZACIÓN DE TABLEROS
  // ============================================================================
  private async otorgarPuntosFinales(partida: PartidaMinijuego, idGanador: string): Promise<void> {
    if (idGanador === 'empate') {
      await this.servicioAuthRanking.registrarResultadoPartida(partida.idJugador1, 50, false);
      await this.servicioAuthRanking.registrarResultadoPartida(partida.idJugador2, 50, false);
      return;
    }

    const idPerdedor =
      idGanador === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;
    await this.servicioAuthRanking.registrarResultadoPartida(
      idGanador,
      partida.puntosEnJuego,
      true,
    );
    await this.servicioAuthRanking.registrarResultadoPartida(idPerdedor, 25, false);
  }

  private crearDatosInicialesJuego(
    tipoJuego: TipoMinijuego,
  ):
    | DatosGato
    | DatosPiedraPapelTijera
    | DatosMemoria
    | DatosAhorcado
    | DatosDamas
    | DatosAjedrez {
    if (tipoJuego === 'gato') {
      return {
        tablero: ['.', '.', '.', '.', '.', '.', '.', '.', '.'],
        simboloJugador1: 'X',
        simboloJugador2: 'O',
      };
    }

    if (tipoJuego === 'piedra_papel_tijera') {
      return {
        rondaActual: 1,
        eleccionJugador1: '',
        eleccionJugador2: '',
        puntosRondaJugador1: 0,
        puntosRondaJugador2: 0,
      };
    }

    if (tipoJuego === 'memoria') {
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

    if (tipoJuego === 'ahorcado') {
      const bancoPalabras = [
        { palabra: 'SATELITE', categoria: 'Espacio y Tecnología' },
        { palabra: 'CORDILLERA', categoria: 'Geografía de Chile' },
        { palabra: 'ALGORITMO', categoria: 'Programación' },
        { palabra: 'ASTRONAUTA', categoria: 'Ciencia' },
        { palabra: 'RELAMPAGO', categoria: 'Naturaleza' },
        { palabra: 'SUBMARINO', categoria: 'Vehículos' },
        { palabra: 'LABERINTO', categoria: 'Desafíos' },
        { palabra: 'ORQUESTA', categoria: 'Música' },
      ];
      const elegida = bancoPalabras[Math.floor(Math.random() * bancoPalabras.length)];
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

    if (tipoJuego === 'damas') {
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
      };
    }

    const tableroAjedrez = [
      'r', 'n', 'b', 'q', 'k', 'b', 'n', 'r',
      'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p',
      '.', '.', '.', '.', '.', '.', '.', '.',
      '.', '.', '.', '.', '.', '.', '.', '.',
      '.', '.', '.', '.', '.', '.', '.', '.',
      '.', '.', '.', '.', '.', '.', '.', '.',
      'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P',
      'R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R',
    ];

    return {
      tablero: tableroAjedrez,
      ultimoMovimiento: '',
    };
  }

  private limpiarPartidaLocal(): void {
    if (this.cancelarEscuchaPartida) {
      this.cancelarEscuchaPartida();
      this.cancelarEscuchaPartida = null;
    }
    this.partidaActiva.set(null);
  }
}