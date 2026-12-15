import { Injectable, inject, signal } from '@angular/core';
import { Database, get, onValue, push, ref, set, update } from '@angular/fire/database';

import { crearDatosInicialesAhorcado } from '../logica-juegos/ahorcado.logica';
import { crearDatosInicialesAjedrez, procesarJugadaAjedrez } from '../logica-juegos/ajedrez.logica';
import {
  crearDatosInicialesDamas,
  obtenerReglasDamasActuales,
  procesarJugadaDamas,
} from '../logica-juegos/damas.logica';
import { crearDatosInicialesGato, verificarGanadorGato } from '../logica-juegos/gato.logica';
import { crearDatosInicialesMemoria } from '../logica-juegos/memoria.logica';
import { crearDatosInicialesPpt, resolverRondaPpt } from '../logica-juegos/ppt.logica';
import { normalizarTablero } from '../logica-juegos/tablero-utilidades';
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

    const nuevaReferencia = push(ref(this.baseDatos, 'partidas'));
    const idPartida = nuevaReferencia.key!;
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
      datosJuego: this.crearDatosInicialesJuego(tipoJuego),
      fechaCreacion: Date.now(),
    };

    await set(nuevaReferencia, nuevaPartida);
    await this.servicioRadar.actualizarEstadoJugador(anfitrion.idUsuario, 'en_partida');
    this.suscribirseAPartida(idPartida);
    return idPartida;
  }

  public async aceptarReto(idPartida: string, miIdUsuario: string): Promise<void> {
    await update(ref(this.baseDatos, `partidas/${idPartida}`), { estado: 'en_curso' });
    await this.servicioRadar.actualizarEstadoJugador(miIdUsuario, 'en_partida');
    this.suscribirseAPartida(idPartida);
  }

  public async cancelarOAbandonarPartida(idPartida: string, miIdUsuario: string): Promise<void> {
    await update(ref(this.baseDatos, `partidas/${idPartida}`), { estado: 'cancelada' });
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

    this.cancelarEscuchaPartida = onValue(ref(this.baseDatos, `partidas/${idPartida}`), (snap) => {
      if (snap.exists()) {
        const datosPartida = snap.val() as PartidaMinijuego;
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
    const nuevoMensajeRef = push(ref(this.baseDatos, `partidas/${idPartida}/mensajesRapidos`));
    const mensaje: MensajeRapidoPartida = {
      idMensaje: nuevoMensajeRef.key!,
      idEmisor: emisor.idUsuario,
      nombreEmisor: emisor.nombreJugador,
      textoPredefinido,
      fechaEnvio: Date.now(),
    };
    await set(nuevoMensajeRef, mensaje);
  }

  // 1. GATO
  public async jugarMovimientoGato(
    partida: PartidaMinijuego,
    indiceCasilla: number,
    miIdUsuario: string,
  ): Promise<void> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return;
    }

    const datos = partida.datosJuego as DatosGato;
    const tableroActual = normalizarTablero(datos.tablero, 9);
    if (tableroActual[indiceCasilla] !== '.') {
      return;
    }

    tableroActual[indiceCasilla] = miIdUsuario === partida.idJugador1 ? 'X' : 'O';
    const simboloGanador = verificarGanadorGato(tableroActual);
    const tableroLleno = tableroActual.every((celda) => celda !== '.');
    const siguienteTurno =
      miIdUsuario === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;
    const refPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);

    if (simboloGanador) {
      const idGanador = simboloGanador === 'X' ? partida.idJugador1 : partida.idJugador2;
      await update(refPartida, {
        'datosJuego/tablero': tableroActual,
        estado: 'finalizada',
        idGanador,
      });
      await this.otorgarPuntosFinales(partida, idGanador);
    } else if (tableroLleno) {
      await update(refPartida, {
        'datosJuego/tablero': tableroActual,
        estado: 'finalizada',
        idGanador: 'empate',
      });
      await this.otorgarPuntosFinales(partida, 'empate');
    } else {
      await update(refPartida, {
        'datosJuego/tablero': tableroActual,
        turnoActual: siguienteTurno,
      });
    }
  }

  // 2. PIEDRA, PAPEL O TIJERA
  public async elegirJugadaPiedraPapelTijera(
    partida: PartidaMinijuego,
    eleccion: 'piedra' | 'papel' | 'tijera',
    miIdUsuario: string,
  ): Promise<void> {
    if (partida.estado !== 'en_curso') {
      return;
    }

    const refPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    const snap = await get(refPartida);
    if (!snap.exists()) {
      return;
    }

    const actual = snap.val() as PartidaMinijuego;
    const datos = actual.datosJuego as DatosPiedraPapelTijera;
    const esJugador1 = miIdUsuario === actual.idJugador1;
    const eleccion1 = esJugador1 ? eleccion : datos.eleccionJugador1;
    const eleccion2 = !esJugador1 ? eleccion : datos.eleccionJugador2;

    if (!eleccion1 || !eleccion2) {
      await update(refPartida, {
        'datosJuego/eleccionJugador1': eleccion1,
        'datosJuego/eleccionJugador2': eleccion2,
      });
      return;
    }

    const ganadorRonda = resolverRondaPpt(eleccion1, eleccion2);
    const puntos1 = datos.puntosRondaJugador1 + (ganadorRonda === 'jugador1' ? 1 : 0);
    const puntos2 = datos.puntosRondaJugador2 + (ganadorRonda === 'jugador2' ? 1 : 0);
    const hayCampeon = puntos1 === 2 || puntos2 === 2 || datos.rondaActual >= 3;

    if (hayCampeon) {
      const idGanador =
        puntos1 > puntos2 ? actual.idJugador1 : puntos2 > puntos1 ? actual.idJugador2 : 'empate';
      await update(refPartida, {
        estado: 'finalizada',
        idGanador,
        'datosJuego/puntosRondaJugador1': puntos1,
        'datosJuego/puntosRondaJugador2': puntos2,
        'datosJuego/eleccionJugador1': '',
        'datosJuego/eleccionJugador2': '',
      });
      await this.otorgarPuntosFinales(actual, idGanador);
    } else {
      await update(refPartida, {
        'datosJuego/rondaActual': datos.rondaActual + 1,
        'datosJuego/puntosRondaJugador1': puntos1,
        'datosJuego/puntosRondaJugador2': puntos2,
        'datosJuego/eleccionJugador1': '',
        'datosJuego/eleccionJugador2': '',
      });
    }
  }

  // 3. MEMORIA RÁPIDA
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
    const refPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    await update(refPartida, { 'datosJuego/cartasVolteadasTurno': nuevasVolteadas });

    if (nuevasVolteadas.length < 2) {
      return;
    }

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
            const idGanador =
              pares1 > pares2
                ? partida.idJugador1
                : pares2 > pares1
                  ? partida.idJugador2
                  : 'empate';
            await update(refPartida, {
              estado: 'finalizada',
              idGanador,
              'datosJuego/cartasDescubiertas': nuevasDescubiertas,
              'datosJuego/cartasVolteadasTurno': [],
              'datosJuego/paresJugador1': pares1,
              'datosJuego/paresJugador2': pares2,
            });
            await this.otorgarPuntosFinales(partida, idGanador);
          } else {
            await update(refPartida, {
              'datosJuego/cartasDescubiertas': nuevasDescubiertas,
              'datosJuego/cartasVolteadasTurno': [],
              'datosJuego/paresJugador1': pares1,
              'datosJuego/paresJugador2': pares2,
            });
          }
        } else {
          const siguienteTurno =
            miIdUsuario === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;
          await update(refPartida, {
            'datosJuego/cartasVolteadasTurno': [],
            turnoActual: siguienteTurno,
          });
        }
      })();
    }, 1000);
  }

  // 4. AHORCADO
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
    const refPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    const siguienteTurno =
      miIdUsuario === partida.idJugador1 ? partida.idJugador2 : partida.idJugador1;

    if (palabraCompleta) {
      const idGanador =
        aciertos1 > aciertos2
          ? partida.idJugador1
          : aciertos2 > aciertos1
            ? partida.idJugador2
            : miIdUsuario;
      await update(refPartida, {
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
      await update(refPartida, {
        estado: 'finalizada',
        idGanador,
        'datosJuego/letrasProbadas': nuevasProbadas,
        'datosJuego/erroresCometidos': nuevosErrores,
      });
      await this.otorgarPuntosFinales(partida, idGanador);
    } else {
      await update(refPartida, {
        'datosJuego/letrasProbadas': nuevasProbadas,
        'datosJuego/erroresCometidos': nuevosErrores,
        'datosJuego/aciertosJugador1': aciertos1,
        'datosJuego/aciertosJugador2': aciertos2,
        turnoActual: acierto ? miIdUsuario : siguienteTurno,
      });
    }
  }

  // 5. DAMAS ESPAÑOLAS
  public obtenerReglasDamasActuales(
    tableroCrudo: unknown,
    esJugador1: boolean,
    fichaObligadaCadena?: number | null,
  ): ReturnType<typeof obtenerReglasDamasActuales> {
    return obtenerReglasDamasActuales(tableroCrudo, esJugador1, fichaObligadaCadena);
  }

  public async moverFichaDamas(
    partida: PartidaMinijuego,
    origen: number,
    destino: number,
    miIdUsuario: string,
  ): Promise<{ exito: boolean; mensajeError?: string; fichaObligadaSiguiente?: number | null }> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return { exito: false };
    }

    const esJugador1 = miIdUsuario === partida.idJugador1;
    const res = procesarJugadaDamas(
      partida.datosJuego as DatosDamas,
      origen,
      destino,
      esJugador1,
    );

    if (!res.exito || !res.tablero) {
      return { exito: false, mensajeError: res.mensajeError };
    }

    await set(ref(this.baseDatos, `partidas/${partida.idPartida}/datosJuego`), {
      tablero: res.tablero,
      fichasCapturadasJugador1: res.capturas1,
      fichasCapturadasJugador2: res.capturas2,
      fichaObligadaCadena: res.fichaObligadaSiguiente ?? null,
      mensajeRegla: res.mensajeRegla ?? '',
    });

    if (res.fichaObligadaSiguiente !== null && res.fichaObligadaSiguiente !== undefined) {
      return { exito: true, fichaObligadaSiguiente: res.fichaObligadaSiguiente };
    }

    const refPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    if (res.juegoTerminado) {
      await update(refPartida, { estado: 'finalizada', idGanador: miIdUsuario });
      await this.otorgarPuntosFinales(partida, miIdUsuario);
    } else {
      const siguienteTurno = esJugador1 ? partida.idJugador2 : partida.idJugador1;
      await update(refPartida, { turnoActual: siguienteTurno });
    }

    return { exito: true, fichaObligadaSiguiente: null };
  }

  // 6. AJEDREZ RELÁMPAGO
  public async moverPiezaAjedrez(
    partida: PartidaMinijuego,
    origen: number,
    destino: number,
    miIdUsuario: string,
  ): Promise<boolean> {
    if (partida.estado !== 'en_curso' || partida.turnoActual !== miIdUsuario) {
      return false;
    }

    const esJugador1 = miIdUsuario === partida.idJugador1;
    const res = procesarJugadaAjedrez(
      partida.datosJuego as DatosAjedrez,
      origen,
      destino,
      esJugador1,
    );

    if (!res.exito || !res.tablero) {
      return false;
    }

    await set(ref(this.baseDatos, `partidas/${partida.idPartida}/datosJuego`), {
      tablero: res.tablero,
      ultimoMovimiento: `${origen}-${destino}`,
    });

    const refPartida = ref(this.baseDatos, `partidas/${partida.idPartida}`);
    if (res.reyCapturado) {
      await update(refPartida, { estado: 'finalizada', idGanador: miIdUsuario });
      await this.otorgarPuntosFinales(partida, miIdUsuario);
    } else {
      const siguienteTurno = esJugador1 ? partida.idJugador2 : partida.idJugador1;
      await update(refPartida, { turnoActual: siguienteTurno });
    }

    return true;
  }

  // PUNTUACIÓN E INICIALIZACIÓN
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

  private crearDatosInicialesJuego(tipoJuego: TipoMinijuego) {
    switch (tipoJuego) {
      case 'gato':
        return crearDatosInicialesGato();
      case 'piedra_papel_tijera':
        return crearDatosInicialesPpt();
      case 'memoria':
        return crearDatosInicialesMemoria();
      case 'ahorcado':
        return crearDatosInicialesAhorcado();
      case 'damas':
        return crearDatosInicialesDamas();
      case 'ajedrez':
        return crearDatosInicialesAjedrez();
    }
  }

  private limpiarPartidaLocal(): void {
    if (this.cancelarEscuchaPartida) {
      this.cancelarEscuchaPartida();
      this.cancelarEscuchaPartida = null;
    }
    this.partidaActiva.set(null);
  }
}