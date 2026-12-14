import { initializeApp, provideFirebaseApp } from '@angular/fire/app';
import { getAuth, provideAuth } from '@angular/fire/auth';
import { getDatabase, provideDatabase } from '@angular/fire/database';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withPreloading, PreloadAllModules } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { environment } from './environments/environment';

// Arranque principal de la aplicación Angular en modo Standalone
bootstrapApplication(AppComponent, {
  providers: [
    // Estrategia nativa de Ionic para reutilizar vistas al navegar
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // Proveedor principal de componentes visuales de Ionic
    provideIonicAngular(),
    // Proveedor de rutas con precarga de módulos en segundo plano
    provideRouter(routes, withPreloading(PreloadAllModules)),
    // Inicialización de Firebase usando las credenciales de environment.ts
    provideFirebaseApp(() => initializeApp(environment.firebaseConfig)),
    // Habilitación del servicio de Autenticación de Firebase
    provideAuth(() => getAuth()),
    // Habilitación de la Base de Datos en Tiempo Real (Realtime Database)
    provideDatabase(() => getDatabase()),
  ],
});