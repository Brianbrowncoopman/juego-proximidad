import { Component, Input, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonChip,
  IonCol,
  IonGrid,
  IonIcon,
  IonLabel,
  IonRow,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chatbubbleEllipsesOutline, closeCircleOutline, trophyOutline } from 'ionicons/icons';

import {
  MENSAJES_RAPIDOS_DISPONIBLES,
  type DatosAhorcado,
  type DatosDamas,
  type DatosGato,
  type DatosMemoria,
  type DatosPiedraPapelTijera,
  type MensajeRapidoPartida,
  type PartidaMinijuego,
  type PerfilJugador,
} from '../../modelos/radar-juegos.modelos';
import { PartidasJuegosService } from '../../servicios/partidas-juegos.service';

@Component({
  selector: 'app-arena-juego',
  templateUrl: './arena-juego.component.html',
  styleUrls: ['./arena-juego.component.scss'],
  standalone: true,
  imports: [
    FormsModule,
    IonBadge,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardSubtitle,
    IonCardTitle,
    IonChip,
    IonCol,
    IonGrid,
    IonIcon,
    IonLabel,
    IonRow,
  ],
})
export class ArenaJuegoComponent {
  @Input({ required: true }) partida!: PartidaMinijuego;
  @Input({ required: true }) jugadorActual!: PerfilJugador;

  public servicioPartidas = inject(PartidasJuegosService);
  public mensajesRapidos = MENSAJES_RAPIDOS_DISPONIBLES;

  public abecedario = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');
  public casillaSeleccionada = signal<number | null>(null);
  public avisoMovimientoDamas = signal<string>('');

  constructor() {
    addIcons({
      trophyOutline,
      closeCircleOutline,
      chatbubbleEllipsesOutline,
    });
  }

  public get soyJugador1(): boolean {
    return this.partida.idJugador1 === this.jugadorActual.idUsuario;
  }

  public get esMiTurno(): boolean {
    return this.partida.turnoActual === this.jugadorActual.idUsuario;
  }

  public get nombreMinijuego(): string {
    switch (this.partida.tipoJuego) {
      case 'gato':
        return 'Gato (Tres en Raya)';
      case 'piedra_papel_tijera':
        return 'Piedra, Papel o Tijera';
      case 'memoria':
        return 'Memoria Rápida';
      case 'ahorcado':
        return 'Duelo de Ahorcado';
      case 'damas':
        return 'Damas Españolas';
      case 'ajedrez':
        return 'Ajedrez Relámpago';
    }
  }

  public get tableroGatoSeguro(): string[] {
    const datos = this.partida.datosJuego as DatosGato;
    const res = Array(9).fill('') as string[];
    if (datos?.tablero) {
      for (let i = 0; i < 9; i++) {
        const val = datos.tablero[i];
        res[i] = val && val !== '.' ? val : '';
      }
    }
    return res;
  }

  public get datosPpt(): DatosPiedraPapelTijera {
    return this.partida.datosJuego as DatosPiedraPapelTijera;
  }

  public get datosMemoria(): DatosMemoria {
    return this.partida.datosJuego as DatosMemoria;
  }

  public get datosAhorcado(): DatosAhorcado {
    return this.partida.datosJuego as DatosAhorcado;
  }

  public get datosDamas(): DatosDamas {
    return this.partida.datosJuego as DatosDamas;
  }

  // Obtiene la guía en vivo de las reglas de Damas Españolas para el turno actual
  public get estadoReglasDamas(): {
    hayCapturaObligatoria: boolean;
    mensajeGuia: string;
  } {
    if (this.partida.tipoJuego !== 'damas' || !this.esMiTurno) {
      return { hayCapturaObligatoria: false, mensajeGuia: '' };
    }
    const reglas = this.servicioPartidas.obtenerReglasDamasActuales(
      this.tablero64Seguro,
      this.soyJugador1,
      this.datosDamas.fichaObligadaCadena ?? null,
    );
    return {
      hayCapturaObligatoria: reglas.hayCapturaObligatoria,
      mensajeGuia: reglas.mensajeGuia,
    };
  }

  public get tablero64Seguro(): string[] {
    const crudo = (this.partida.datosJuego as { tablero?: unknown })?.tablero;
    const res = Array(64).fill('.') as string[];
    if (Array.isArray(crudo)) {
      for (let i = 0; i < 64; i++) {
        res[i] = crudo[i] || '.';
      }
    } else if (crudo && typeof crudo === 'object') {
      const mapa = crudo as Record<string, string>;
      for (let i = 0; i < 64; i++) {
        res[i] = mapa[String(i)] || '.';
      }
    }
    return res;
  }

  public get yaElegiPpt(): boolean {
    return this.soyJugador1
      ? Boolean(this.datosPpt.eleccionJugador1)
      : Boolean(this.datosPpt.eleccionJugador2);
  }

  public get listaMensajesRapidos(): MensajeRapidoPartida[] {
    if (!this.partida.mensajesRapidos) {
      return [];
    }
    return Object.values(this.partida.mensajesRapidos)
      .sort((a, b) => a.fechaEnvio - b.fechaEnvio)
      .slice(-4);
  }

  public get letrasPalabraAhorcado(): string[] {
    const probadas = this.datosAhorcado.letrasProbadas || [];
    return this.datosAhorcado.palabraSecreta
      .split('')
      .map((letra) => (probadas.includes(letra) ? letra : '_'));
  }

  public async aceptarReto(): Promise<void> {
    await this.servicioPartidas.aceptarReto(this.partida.idPartida, this.jugadorActual.idUsuario);
  }

  public async cancelarOAbandonar(): Promise<void> {
    await this.servicioPartidas.cancelarOAbandonarPartida(
      this.partida.idPartida,
      this.jugadorActual.idUsuario,
    );
  }

  public async cerrarAlFinalizar(): Promise<void> {
    this.casillaSeleccionada.set(null);
    this.avisoMovimientoDamas.set('');
    await this.servicioPartidas.salirDePartidaFinalizada(this.jugadorActual.idUsuario);
  }

  public async enviarFrase(texto: string): Promise<void> {
    await this.servicioPartidas.enviarMensajeRapido(
      this.partida.idPartida,
      this.jugadorActual,
      texto,
    );
  }

  public async tocarCasillaGato(indice: number): Promise<void> {
    await this.servicioPartidas.jugarMovimientoGato(
      this.partida,
      indice,
      this.jugadorActual.idUsuario,
    );
  }

  public async seleccionarPpt(opcion: 'piedra' | 'papel' | 'tijera'): Promise<void> {
    await this.servicioPartidas.elegirJugadaPiedraPapelTijera(
      this.partida,
      opcion,
      this.jugadorActual.idUsuario,
    );
  }

  public async tocarCartaMemoria(indice: number): Promise<void> {
    await this.servicioPartidas.voltearCartaMemoria(
      this.partida,
      indice,
      this.jugadorActual.idUsuario,
    );
  }

  public esCartaVisible(indice: number): boolean {
    const descubiertas = this.datosMemoria.cartasDescubiertas || [];
    const volteadas = this.datosMemoria.cartasVolteadasTurno || [];
    return descubiertas.includes(indice) || volteadas.includes(indice);
  }

  public async seleccionarLetraAhorcado(letra: string): Promise<void> {
    await this.servicioPartidas.probarLetraAhorcado(
      this.partida,
      letra,
      this.jugadorActual.idUsuario,
    );
  }

  public letraYaProbada(letra: string): boolean {
    return (this.datosAhorcado.letrasProbadas || []).includes(letra);
  }

  public async tocarCasillaTablero8x8(indice: number): Promise<void> {
    if (!this.esMiTurno) {
      return;
    }

    const fichaCadena =
      this.partida.tipoJuego === 'damas' ? (this.datosDamas.fichaObligadaCadena ?? null) : null;

    if (fichaCadena !== null) {
      this.casillaSeleccionada.set(fichaCadena);
    }

    const origenActual = this.casillaSeleccionada();
    const tablero = this.tablero64Seguro;
    const piezaTocada = tablero[indice];

    if (this.esMiPieza(piezaTocada) && fichaCadena === null) {
      this.avisoMovimientoDamas.set('');
      this.casillaSeleccionada.set(origenActual === indice ? null : indice);
      return;
    }

    if (origenActual !== null) {
      if (this.partida.tipoJuego === 'damas') {
        const resultado = await this.servicioPartidas.moverFichaDamas(
          this.partida,
          origenActual,
          indice,
          this.jugadorActual.idUsuario,
        );

        if (resultado.exito) {
          this.avisoMovimientoDamas.set('');
          this.casillaSeleccionada.set(resultado.fichaObligadaSiguiente ?? null);
        } else if (resultado.mensajeError) {
          this.avisoMovimientoDamas.set(resultado.mensajeError);
        }
      } else {
        const exito = await this.servicioPartidas.moverPiezaAjedrez(
          this.partida,
          origenActual,
          indice,
          this.jugadorActual.idUsuario,
        );

        if (exito) {
          this.casillaSeleccionada.set(null);
        }
      }
    }
  }

  private esMiPieza(pieza: string): boolean {
    if (!pieza || pieza === '.') {
      return false;
    }
    if (this.partida.tipoJuego === 'damas') {
      return this.soyJugador1 ? pieza === 'b' || pieza === 'B' : pieza === 'n' || pieza === 'N';
    }
    const esBlanca = pieza === pieza.toUpperCase();
    return this.soyJugador1 === esBlanca;
  }

  public esCasillaOscura(indice: number): boolean {
    const fila = Math.floor(indice / 8);
    const col = indice % 8;
    return (fila + col) % 2 === 1;
  }

  public obtenerSimboloAjedrez(codigo: string): string {
    const mapaPiezas: Record<string, string> = {
      K: '♔',
      Q: '♕',
      R: '♖',
      B: '♗',
      N: '♘',
      P: '♙',
      k: '♚',
      q: '♛',
      r: '♜',
      b: '♝',
      n: '♞',
      p: '♟',
    };
    return mapaPiezas[codigo] || '';
  }
}