import { Component, type OnDestroy, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToggle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  eyeOffOutline,
  gameControllerOutline,
  locateOutline,
  logInOutline,
  logOutOutline,
  mapOutline,
  peopleOutline,
  personAddOutline,
  radioOutline,
  trophyOutline,
} from 'ionicons/icons';
import * as L from 'leaflet';

import { ArenaJuegoComponent } from '../componentes/arena-juego/arena-juego.component';
import type { JugadorCercano, TipoMinijuego } from '../modelos/radar-juegos.modelos';
import { AutenticacionRankingService } from '../servicios/autenticacion-ranking.service';
import { PartidasJuegosService } from '../servicios/partidas-juegos.service';
import { RadarProximidadService } from '../servicios/radar-proximidad.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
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
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonRange,
    IonSegment,
    IonSegmentButton,
    IonTitle,
    IonToggle,
    IonToolbar,
    ArenaJuegoComponent,
  ],
})
export class HomePage implements OnDestroy {
  // Inyección de nuestros tres servicios principales y el controlador de notificaciones Toast
  public servicioAuth = inject(AutenticacionRankingService);
  public servicioRadar = inject(RadarProximidadService);
  public servicioPartidas = inject(PartidasJuegosService);
  private controladorToast = inject(ToastController);

  // Variables del formulario de autenticación con correo y contraseña
  public modoRegistro = signal<boolean>(false);
  public apodoIngresado = '';
  public correoIngresado = '';
  public contrasenaIngresada = '';
  public cargandoIngreso = signal<boolean>(false);

  // Control de pestaña principal una vez iniciada la sesión
  public pestanaActiva = signal<'radar' | 'ranking'>('radar');

  // Instancias internas del mapa Leaflet y sus capas gráficas
  private mapaLeaflet: L.Map | null = null;
  private marcadorMiPosicion: L.CircleMarker | null = null;
  private circuloRadioJuego: L.Circle | null = null;
  private marcadoresRivales = new Map<string, L.CircleMarker>();
  private primerCentradoRealizado = false;

  constructor() {
    // Registro de todos los íconos de Ionicons usados en la pantalla principal
    addIcons({
      gameControllerOutline,
      locateOutline,
      logInOutline,
      logOutOutline,
      mapOutline,
      peopleOutline,
      personAddOutline,
      radioOutline,
      trophyOutline,
      eyeOffOutline,
    });

    // Efecto reactivo: actualiza el mapa cuando cambia nuestra ubicación, el radio o los jugadores cercanos
    effect(() => {
      const ubicacion = this.servicioRadar.miUbicacion();
      const radioMetros = this.servicioRadar.radioJuegoMetros();
      const cercanos = this.servicioRadar.jugadoresCercanos();

      if (ubicacion && this.mapaLeaflet) {
        this.actualizarElementosEnMapa(ubicacion.latitud, ubicacion.longitud, radioMetros, cercanos);
      }
    });
  }

  // Alterna entre el formulario de Iniciar Sesión y el de Crear Cuenta Nueva
  public alternarModoAcceso(): void {
    this.modoRegistro.set(!this.modoRegistro());
  }

  // Procesa tanto el inicio de sesión como el registro con correo y contraseña
  public async procesarAcceso(): Promise<void> {
    if (!this.correoIngresado.trim() || !this.contrasenaIngresada) {
      await this.mostrarMensaje('Ingresa tu correo electrónico y contraseña.', 'warning');
      return;
    }

    if (this.modoRegistro() && !this.apodoIngresado.trim()) {
      await this.mostrarMensaje('Ingresa el apodo con el que te verán otros jugadores.', 'warning');
      return;
    }

    this.cargandoIngreso.set(true);

    try {
      // 1. Autenticamos o registramos en Firebase según el modo elegido
      const perfil = this.modoRegistro()
        ? await this.servicioAuth.registrarUsuarioConCorreo(
            this.correoIngresado,
            this.contrasenaIngresada,
            this.apodoIngresado,
          )
        : await this.servicioAuth.iniciarSesionConCorreo(
            this.correoIngresado,
            this.contrasenaIngresada,
          );

      // 2. Activamos la escucha de retos entrantes hacia nuestro usuario
      this.servicioPartidas.escucharInvitacionesParaMi(perfil.idUsuario);

      // 3. Encendemos el rastreo GPS en tiempo real
      await this.servicioRadar.iniciarRadar(perfil.idUsuario, perfil.nombreJugador);

      // 4. Esperamos a que Angular renderice el contenedor y creamos el mapa
      setTimeout(() => {
        this.inicializarMapaLeaflet();
      }, 400);
    } catch (error) {
      const mensajeLegible = this.traducirErrorFirebase(error);
      await this.mostrarMensaje(mensajeLegible, 'danger');
    } finally {
      this.cargandoIngreso.set(false);
    }
  }

  // Traduce los códigos de error de Firebase Auth a mensajes claros en español
  private traducirErrorFirebase(error: unknown): string {
    const texto = error instanceof Error ? error.message : String(error);

    if (texto.includes('auth/invalid-email')) {
      return 'El formato del correo electrónico no es válido.';
    }
    if (texto.includes('auth/user-not-found') || texto.includes('auth/invalid-credential')) {
      return 'Correo o contraseña incorrectos. Verifica tus datos o regístrate.';
    }
    if (texto.includes('auth/wrong-password')) {
      return 'La contraseña ingresada es incorrecta.';
    }
    if (texto.includes('auth/email-already-in-use')) {
      return 'Este correo ya está registrado. Cambia a Iniciar Sesión.';
    }
    if (texto.includes('auth/weak-password')) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    return texto;
  }

  // Inicializa el lienzo del mapa Leaflet con OpenStreetMap
  private inicializarMapaLeaflet(): void {
    const contenedor = document.getElementById('mapa-radar');
    if (!contenedor || this.mapaLeaflet) {
      return;
    }

    this.primerCentradoRealizado = false;
    const ubicacionActual = this.servicioRadar.miUbicacion();
    const latInicial = ubicacionActual ? ubicacionActual.latitud : -33.511;
    const lngInicial = ubicacionActual ? ubicacionActual.longitud : -70.752;

    this.mapaLeaflet = L.map('mapa-radar', {
      center: [latInicial, lngInicial],
      zoom: 16,
      zoomControl: true,
    });

    // Capa de calles gratuita de OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(this.mapaLeaflet);

    // Marcador azul para nuestra propia posición
    this.marcadorMiPosicion = L.circleMarker([latInicial, lngInicial], {
      radius: 9,
      fillColor: '#2563eb',
      color: '#ffffff',
      weight: 3,
      opacity: 1,
      fillOpacity: 1,
    })
      .addTo(this.mapaLeaflet)
      .bindPopup('📍 Tú estás aquí');

    // Círculo visual que delimita el radio parametrizado donde se puede jugar
    this.circuloRadioJuego = L.circle([latInicial, lngInicial], {
      radius: this.servicioRadar.radioJuegoMetros(),
      color: '#16a34a',
      fillColor: '#22c55e',
      fillOpacity: 0.14,
      weight: 2,
    }).addTo(this.mapaLeaflet);

    // Forzamos el recálculo del tamaño del contenedor para evitar el cuadro en blanco
    setTimeout(() => {
      this.mapaLeaflet?.invalidateSize();
      if (ubicacionActual) {
        this.mapaLeaflet?.setView([ubicacionActual.latitud, ubicacionActual.longitud], 16);
        this.primerCentradoRealizado = true;
      }
    }, 300);
  }

  // Actualiza posición propia, círculo de radio y marcadores de los rivales en el mapa
  private actualizarElementosEnMapa(
    latitud: number,
    longitud: number,
    radioMetros: number,
    cercanos: JugadorCercano[],
  ): void {
    if (!this.mapaLeaflet) {
      return;
    }

    const nuevaPos: L.LatLngExpression = [latitud, longitud];

    // Si es la primera lectura real que llega después de abrir el mapa, centramos la cámara ahí
    if (!this.primerCentradoRealizado) {
      this.mapaLeaflet.setView(nuevaPos, 16);
      this.mapaLeaflet.invalidateSize();
      this.primerCentradoRealizado = true;
    }

    if (this.marcadorMiPosicion) {
      this.marcadorMiPosicion.setLatLng(nuevaPos);
    }

    if (this.circuloRadioJuego) {
      this.circuloRadioJuego.setLatLng(nuevaPos);
      this.circuloRadioJuego.setRadius(radioMetros);
    }

    // Limpiamos marcadores de jugadores que ya no están en la lista cercana
    const idsActivos = new Set(cercanos.map((j) => j.idUsuario));
    this.marcadoresRivales.forEach((marcador, idUsuario) => {
      if (!idsActivos.has(idUsuario)) {
        marcador.remove();
        this.marcadoresRivales.delete(idUsuario);
      }
    });

    // Creamos o actualizamos el marcador de cada jugador detectado
    cercanos.forEach((jugador) => {
      const colorMarcador = jugador.dentroDeRadioJuego ? '#16a34a' : '#f59e0b';
      const etiquetaEstado = jugador.dentroDeRadioJuego
        ? `🟢 ¡En rango de juego! (${jugador.distanciaMetros}m)`
        : `🟡 Fuera de rango (${jugador.distanciaMetros}m)`;

      const existente = this.marcadoresRivales.get(jugador.idUsuario);
      if (existente) {
        existente.setLatLng([jugador.latitud, jugador.longitud]);
        existente.setStyle({ fillColor: colorMarcador, color: colorMarcador });
        existente.setPopupContent(`<strong>${jugador.nombreJugador}</strong><br>${etiquetaEstado}`);
      } else if (this.mapaLeaflet) {
        const nuevoMarcador = L.circleMarker([jugador.latitud, jugador.longitud], {
          radius: 8,
          fillColor: colorMarcador,
          color: '#ffffff',
          weight: 2,
          opacity: 1,
          fillOpacity: 0.95,
        })
          .addTo(this.mapaLeaflet)
          .bindPopup(`<strong>${jugador.nombreJugador}</strong><br>${etiquetaEstado}`);

        this.marcadoresRivales.set(jugador.idUsuario, nuevoMarcador);
      }
    });
  }

  // Centra la cámara del mapa sobre nuestra ubicación GPS actual
  public centrarEnMiUbicacion(): void {
    const ubicacion = this.servicioRadar.miUbicacion();
    if (ubicacion && this.mapaLeaflet) {
      this.mapaLeaflet.invalidateSize();
      this.mapaLeaflet.setView([ubicacion.latitud, ubicacion.longitud], 16);
    }
  }

  // Botón directo de activación GPS (esencial para iPhone/Safari y Android)
  public async activarGpsManual(): Promise<void> {
    const jugador = this.servicioAuth.jugadorActual();
    if (!jugador) {
      return;
    }

    const exito = await this.servicioRadar.solicitarUbicacionDirecta(
      jugador.idUsuario,
      jugador.nombreJugador,
    );

    if (exito) {
      this.centrarEnMiUbicacion();
      await this.mostrarMensaje('📍 Ubicación GPS activada correctamente.', 'success');
    }
  }

  // Cambia de pestaña entre Radar y Ranking (recalcula el tamaño del mapa al volver)
  public cambiarPestana(evento: CustomEvent): void {
    const valor = evento.detail.value as 'radar' | 'ranking';
    this.pestanaActiva.set(valor);

    if (valor === 'radar') {
      setTimeout(() => {
        if (this.mapaLeaflet) {
          this.mapaLeaflet.invalidateSize();
        } else {
          this.inicializarMapaLeaflet();
        }
      }, 200);
    }
  }

  // Maneja el cambio del deslizador de distancia máxima (radio en metros)
  public alCambiarRadio(evento: CustomEvent): void {
    const nuevosMetros = Number(evento.detail.value);
    this.servicioRadar.cambiarRadioJuego(nuevosMetros);
  }

  // Activa o desactiva el modo fantasma
  public async alCambiarModoFantasma(evento: CustomEvent): Promise<void> {
    const activar = Boolean(evento.detail.checked);
    const jugador = this.servicioAuth.jugadorActual();
    if (jugador) {
      await this.servicioRadar.alternarModoFantasma(jugador.idUsuario, activar);
      await this.mostrarMensaje(
        activar ? '👻 Modo Fantasma activado (oculto del radar).' : '📡 Ahora eres visible en el radar.',
        'medium',
      );
    }
  }

  // Envía un reto de minijuego a un rival que esté dentro del radio permitido
  public async retarAJugador(rival: JugadorCercano, tipoJuego: TipoMinijuego): Promise<void> {
    const anfitrion = this.servicioAuth.jugadorActual();
    if (!anfitrion) {
      return;
    }

    try {
      await this.servicioPartidas.enviarReto(anfitrion, rival, tipoJuego);
    } catch (error) {
      const mensajeError = error instanceof Error ? error.message : 'No se pudo enviar el reto.';
      await this.mostrarMensaje(mensajeError, 'warning');
    }
  }

  // Cierra sesión, apaga el GPS y limpia el mapa
  public async salirDelRadar(): Promise<void> {
    const jugador = this.servicioAuth.jugadorActual();
    await this.servicioRadar.detenerRadar(jugador?.idUsuario);
    await this.servicioAuth.cerrarSesion();

    if (this.mapaLeaflet) {
      this.mapaLeaflet.remove();
      this.mapaLeaflet = null;
    }
    this.marcadoresRivales.clear();
  }

  // Utilidad para mostrar mensajes flotantes informativos
  private async mostrarMensaje(texto: string, color: string): Promise<void> {
    const toast = await this.controladorToast.create({
      message: texto,
      duration: 2800,
      color,
      position: 'top',
    });
    await toast.present();
  }

  // Limpieza obligatoria al destruir el componente
  public ngOnDestroy(): void {
    const jugador = this.servicioAuth.jugadorActual();
    void this.servicioRadar.detenerRadar(jugador?.idUsuario);
    if (this.mapaLeaflet) {
      this.mapaLeaflet.remove();
    }
  }
}