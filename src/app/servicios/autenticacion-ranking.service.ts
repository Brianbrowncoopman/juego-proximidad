import { Injectable, inject, signal } from '@angular/core';
import {
  Auth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from '@angular/fire/auth';
import { Database, get, onValue, orderByChild, query, ref, set, update } from '@angular/fire/database';

import type { PerfilJugador } from '../modelos/radar-juegos.modelos';

@Injectable({
  providedIn: 'root',
})
export class AutenticacionRankingService {
  // Inyección de dependencias de Firebase Auth y Realtime Database
  private autenticacion = inject(Auth);
  private baseDatos = inject(Database);

  // Señal reactiva con el perfil del jugador actualmente conectado
  public jugadorActual = signal<PerfilJugador | null>(null);

  // Señal reactiva con la lista ordenada de los mejores jugadores (Ranking)
  public tablaRanking = signal<PerfilJugador[]>([]);

  // Método para registrar un jugador nuevo con correo, contraseña y apodo
  public async registrarUsuarioConCorreo(
    correo: string,
    contrasena: string,
    nombreJugador: string,
  ): Promise<PerfilJugador> {
    const correoLimpio = correo.trim();
    const nombreLimpio = nombreJugador.trim();

    if (!correoLimpio || !contrasena || !nombreLimpio) {
      throw new Error('Debes completar tu apodo, correo electrónico y contraseña.');
    }

    if (contrasena.length < 6) {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }

    // Creamos la cuenta en Firebase Authentication
    const credencial = await createUserWithEmailAndPassword(
      this.autenticacion,
      correoLimpio,
      contrasena,
    );
    const idUsuario = credencial.user.uid;

    // Creamos el perfil inicial del jugador en Realtime Database con 0 puntos
    const perfilNuevo: PerfilJugador = {
      idUsuario,
      nombreJugador: nombreLimpio,
      puntosTotales: 0,
      partidasGanadas: 0,
      partidasJugadas: 0,
      fechaRegistro: Date.now(),
    };

    const referenciaUsuario = ref(this.baseDatos, `usuarios/${idUsuario}`);
    await set(referenciaUsuario, {
      ...perfilNuevo,
      correoElectronico: correoLimpio,
    });

    // Guardamos el perfil en nuestra señal reactiva y escuchamos el ranking
    this.jugadorActual.set(perfilNuevo);
    this.escucharRankingEnTiempoReal();

    return perfilNuevo;
  }

  // Método para iniciar sesión con una cuenta ya registrada mediante correo y contraseña
  public async iniciarSesionConCorreo(correo: string, contrasena: string): Promise<PerfilJugador> {
    const correoLimpio = correo.trim();

    if (!correoLimpio || !contrasena) {
      throw new Error('Debes ingresar tu correo electrónico y contraseña.');
    }

    // Autenticamos contra Firebase Authentication
    const credencial = await signInWithEmailAndPassword(
      this.autenticacion,
      correoLimpio,
      contrasena,
    );
    const idUsuario = credencial.user.uid;

    // Recuperamos su perfil y puntaje acumulado desde Realtime Database
    const referenciaUsuario = ref(this.baseDatos, `usuarios/${idUsuario}`);
    const instantanea = await get(referenciaUsuario);

    let perfil: PerfilJugador;

    if (instantanea.exists()) {
      perfil = instantanea.val() as PerfilJugador;
    } else {
      // Respaldo en caso de que el usuario exista en Auth pero no tenga nodo en la base de datos
      const nombrePorDefecto = correoLimpio.split('@')[0] || 'Jugador';
      perfil = {
        idUsuario,
        nombreJugador: nombrePorDefecto,
        puntosTotales: 0,
        partidasGanadas: 0,
        partidasJugadas: 0,
        fechaRegistro: Date.now(),
      };
      await set(referenciaUsuario, {
        ...perfil,
        correoElectronico: correoLimpio,
      });
    }

    // Guardamos el perfil en nuestra señal reactiva y escuchamos el ranking
    this.jugadorActual.set(perfil);
    this.escucharRankingEnTiempoReal();

    return perfil;
  }

  // Método para escuchar en tiempo real los puntajes de todos los jugadores y ordenarlos
  public escucharRankingEnTiempoReal(): void {
    // Consultamos el nodo 'usuarios' ordenado por 'puntosTotales'
    const consultaRanking = query(ref(this.baseDatos, 'usuarios'), orderByChild('puntosTotales'));

    onValue(consultaRanking, (instantanea) => {
      const listaTemporal: PerfilJugador[] = [];

      instantanea.forEach((hijo) => {
        const datosJugador = hijo.val() as PerfilJugador;
        listaTemporal.push(datosJugador);
      });

      // Firebase ordena de menor a mayor, así que invertimos para tener el Top 1 arriba
      listaTemporal.sort((a, b) => b.puntosTotales - a.puntosTotales);

      // Actualizamos la señal con el ranking actualizado
      this.tablaRanking.set(listaTemporal);

      // Sincronizamos también los datos del jugador actual si está conectado
      const actual = this.jugadorActual();
      if (actual) {
        const miPerfilActualizado = listaTemporal.find((j) => j.idUsuario === actual.idUsuario);
        if (miPerfilActualizado) {
          this.jugadorActual.set(miPerfilActualizado);
        }
      }
    });
  }

  // Método para sumar puntos al finalizar una partida (por victoria, empate o participación)
  public async registrarResultadoPartida(
    idUsuario: string,
    puntosGanados: number,
    esVictoria: boolean,
  ): Promise<void> {
    const referenciaUsuario = ref(this.baseDatos, `usuarios/${idUsuario}`);
    const instantanea = await get(referenciaUsuario);

    if (instantanea.exists()) {
      const datosActuales = instantanea.val() as PerfilJugador;

      // Calculamos los nuevos acumulados
      const nuevosPuntos = (datosActuales.puntosTotales || 0) + puntosGanados;
      const nuevasVictorias = (datosActuales.partidasGanadas || 0) + (esVictoria ? 1 : 0);
      const nuevasJugadas = (datosActuales.partidasJugadas || 0) + 1;

      // Guardamos la actualización en Firebase
      await update(referenciaUsuario, {
        puntosTotales: nuevosPuntos,
        partidasGanadas: nuevasVictorias,
        partidasJugadas: nuevasJugadas,
      });
    }
  }

  // Método para cerrar la sesión del usuario actual
  public async cerrarSesion(): Promise<void> {
    await signOut(this.autenticacion);
    this.jugadorActual.set(null);
  }
}