import { Injectable, inject, signal } from '@angular/core';
import { Database, onValue, query, ref, remove, set, update, orderByChild, startAt, endAt } from '@angular/fire/database';
import { Capacitor } from '@capacitor/core';
import { Geolocation, type Position } from '@capacitor/geolocation';
import * as geofire from 'geofire-common';

import type { EstadoJugador, JugadorCercano, UbicacionJugador } from '../modelos/radar-juegos.modelos';

@Injectable({
  providedIn: 'root',
})
export class RadarProximidadService {
  // Inyección de la base de datos en tiempo real de Firebase
  private baseDatos = inject(Database);

  // Parámetro configurable: radio máximo en metros para poder retar a otro jugador (por defecto 100 metros)
  public radioJuegoMetros = signal<number>(100);

  // Parámetro configurable: radio de visibilidad en el mapa en metros (por defecto 2000 metros = 2 km)
  public radioMapaMetros = signal<number>(2000);

  // Señal con nuestras coordenadas actuales
  public miUbicacion = signal<{ latitud: number; longitud: number } | null>(null);

  // Señal con la lista de jugadores detectados cerca en tiempo real
  public jugadoresCercanos = signal<JugadorCercano[]>([]);

  // Señal para controlar si el jugador activó el modo fantasma (ocultarse del mapa)
  public modoFantasmaActivo = signal<boolean>(false);

  // Identificadores internos para limpiar los observadores de GPS al salir
  private idObservadorCapacitor: string | null = null;
  private idObservadorWeb: number | null = null;

  // Método para iniciar el rastreo GPS (compatible con Android, iOS y Navegador Web)
  public async iniciarRadar(idUsuario: string, nombreJugador: string): Promise<void> {
    // 1. Si estamos en Android o iOS nativo, solicitamos permisos nativos mediante Capacitor
    if (Capacitor.isNativePlatform()) {
      const estadoPermiso = await Geolocation.requestPermissions();
      if (estadoPermiso.location !== 'granted' && estadoPermiso.coarseLocation !== 'granted') {
        throw new Error('Se requieren permisos de ubicación GPS para usar el radar de jugadores.');
      }

      this.idObservadorCapacitor = await Geolocation.watchPosition(
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 3000,
        },
        (posicion: Position | null, error) => {
          if (error) {
            console.error('Error GPS nativo:', error);
            return;
          }
          if (posicion) {
            this.procesarNuevaCoordenada(
              idUsuario,
              nombreJugador,
              posicion.coords.latitude,
              posicion.coords.longitude,
            );
          }
        },
      );
      return;
    }

    // 2. Si estamos en Navegador Web (PC), usamos directamente la API estándar del navegador
    if (!('geolocation' in navigator)) {
      throw new Error('Tu navegador no soporta geolocalización.');
    }

    this.idObservadorWeb = navigator.geolocation.watchPosition(
      (posicion) => {
        this.procesarNuevaCoordenada(
          idUsuario,
          nombreJugador,
          posicion.coords.latitude,
          posicion.coords.longitude,
        );
      },
      (error) => {
        console.error('Error de geolocalización web:', error.message);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 3000,
      },
    );
  }

  // Procesa las coordenadas recibidas, actualiza Firebase y busca rivales cercanos
  private procesarNuevaCoordenada(
    idUsuario: string,
    nombreJugador: string,
    latitud: number,
    longitud: number,
  ): void {
    this.miUbicacion.set({ latitud, longitud });
    void this.actualizarMiUbicacionEnNube(idUsuario, nombreJugador, latitud, longitud);
    this.buscarJugadoresEnRadar(idUsuario, latitud, longitud);
  }

  // Método para guardar nuestra latitud, longitud y geohash en Firebase
  private async actualizarMiUbicacionEnNube(
    idUsuario: string,
    nombreJugador: string,
    latitud: number,
    longitud: number,
  ): Promise<void> {
    const codigoGeohash = geofire.geohashForLocation([latitud, longitud]);
    const estadoActual: EstadoJugador = this.modoFantasmaActivo() ? 'fantasma' : 'disponible';

    const referenciaUbicacion = ref(this.baseDatos, `ubicaciones/${idUsuario}`);

    const datosUbicacion: UbicacionJugador = {
      idUsuario,
      nombreJugador,
      latitud,
      longitud,
      geohash: codigoGeohash,
      estado: estadoActual,
      ultimaActualizacion: Date.now(),
    };

    await set(referenciaUbicacion, datosUbicacion);
  }

  // Método para consultar en Firebase solo los usuarios dentro del radio de visibilidad
  private buscarJugadoresEnRadar(miIdUsuario: string, miLatitud: number, miLongitud: number): void {
    const radioBusqueda = this.radioMapaMetros();
    const limitesGeohash = geofire.geohashQueryBounds([miLatitud, miLongitud], radioBusqueda);
    const mapaJugadoresDetectados = new Map<string, JugadorCercano>();

    limitesGeohash.forEach((limite) => {
      const consultaEspacial = query(
        ref(this.baseDatos, 'ubicaciones'),
        orderByChild('geohash'),
        startAt(limite[0]),
        endAt(limite[1]),
      );

      onValue(consultaEspacial, (instantanea) => {
        instantanea.forEach((hijo) => {
          const idJugador = hijo.key;
          if (!idJugador || idJugador === miIdUsuario) {
            return;
          }

          const datos = hijo.val() as UbicacionJugador;

          if (datos.estado === 'fantasma') {
            mapaJugadoresDetectados.delete(idJugador);
            return;
          }

          const distanciaKm = geofire.distanceBetween(
            [miLatitud, miLongitud],
            [datos.latitud, datos.longitud],
          );
          const distanciaMetros = Math.round(distanciaKm * 1000);

          if (distanciaMetros <= radioBusqueda) {
            mapaJugadoresDetectados.set(idJugador, {
              ...datos,
              distanciaMetros,
              dentroDeRadioJuego: distanciaMetros <= this.radioJuegoMetros(),
            });
          } else {
            mapaJugadoresDetectados.delete(idJugador);
          }
        });

        const listaOrdenada = Array.from(mapaJugadoresDetectados.values()).sort(
          (a, b) => a.distanciaMetros - b.distanciaMetros,
        );
        this.jugadoresCercanos.set(listaOrdenada);
      });
    });
  }

  // Método para cambiar el radio máximo permitido para iniciar partidas
  public cambiarRadioJuego(nuevosMetros: number): void {
    this.radioJuegoMetros.set(nuevosMetros);

    const listaActualizada = this.jugadoresCercanos().map((jugador) => ({
      ...jugador,
      dentroDeRadioJuego: jugador.distanciaMetros <= nuevosMetros,
    }));

    this.jugadoresCercanos.set(listaActualizada);
  }

  // Método para activar o desactivar el modo fantasma
  public async alternarModoFantasma(idUsuario: string, activar: boolean): Promise<void> {
    this.modoFantasmaActivo.set(activar);
    const referenciaUbicacion = ref(this.baseDatos, `ubicaciones/${idUsuario}`);
    await update(referenciaUbicacion, {
      estado: activar ? 'fantasma' : 'disponible',
      ultimaActualizacion: Date.now(),
    });
  }

  // Método para actualizar el estado del jugador
  public async actualizarEstadoJugador(idUsuario: string, nuevoEstado: EstadoJugador): Promise<void> {
    const referenciaUbicacion = ref(this.baseDatos, `ubicaciones/${idUsuario}`);
    await update(referenciaUbicacion, {
      estado: nuevoEstado,
      ultimaActualizacion: Date.now(),
    });
  }

  // Método para detener el GPS y eliminar nuestra ubicación activa al salir
  public async detenerRadar(idUsuario?: string): Promise<void> {
    if (this.idObservadorCapacitor) {
      await Geolocation.clearWatch({ id: this.idObservadorCapacitor });
      this.idObservadorCapacitor = null;
    }

    if (this.idObservadorWeb !== null) {
      navigator.geolocation.clearWatch(this.idObservadorWeb);
      this.idObservadorWeb = null;
    }

    if (idUsuario) {
      const referenciaUbicacion = ref(this.baseDatos, `ubicaciones/${idUsuario}`);
      await remove(referenciaUbicacion);
    }
  }
}