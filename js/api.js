// ============================================================
// DOCENTES JB — hablar con Apps Script
//
// LA REGLA QUE HACE QUE ESTO FUNCIONE
// Apps Script no manda cabeceras CORS. Un POST con
// 'Content-Type: application/json' obliga al navegador a preguntar
// antes (preflight), Apps Script no contesta esa pregunta y la llamada
// se cae con un error de red que PARECE que el servidor está apagado.
//
// Con 'text/plain' el navegador manda el POST derecho, sin preguntar.
// Por eso el JSON viaja como TEXTO. No lo cambies.
// ============================================================

const API = {

  /** La sesión guardada en este teléfono, o "". */
  sesion() {
    try { return localStorage.getItem('djb_sesion') || ''; }
    catch (e) { return ''; }
  },

  guardarSesion(token) {
    try {
      if (token) localStorage.setItem('djb_sesion', token);
      else localStorage.removeItem('djb_sesion');
    } catch (e) { /* modo privado: la sesión dura lo que la pestaña */ }
  },

  /** Una descripción corta del aparato, para que se vea en tu panel. */
  aparato() {
    const ua = navigator.userAgent || '';
    let s = 'Navegador';
    if (/iPhone|iPad|iPod/i.test(ua)) s = 'iPhone/iPad';
    else if (/Android/i.test(ua)) s = 'Android';
    else if (/Windows/i.test(ua)) s = 'Windows';
    else if (/Macintosh/i.test(ua)) s = 'Mac';
    if (window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone) s += ' · app instalada';
    return s;
  },

  /**
   * Manda una acción al servidor y devuelve lo que conteste.
   * Nunca truena: si no hay red, devuelve {ok:false} con un mensaje
   * que el profesor pueda entender.
   */
  async llamar(accion, datos) {
    if (!CONFIG.API || CONFIG.API.indexOf('PEGA_AQUI') === 0) {
      return { ok: false, error: 'Falta configurar la liga de la API en js/config.js.' };
    }

    const cuerpo = Object.assign({ accion, aparato: this.aparato() }, datos || {});

    try {
      const r = await fetch(CONFIG.API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(cuerpo),
        redirect: 'follow'
      });

      const texto = await r.text();

      // Si Apps Script contesta HTML en vez de JSON, casi siempre es
      // que la implementación NO está publicada como «Cualquier
      // persona» y Google está mandando su pantalla de inicio de sesión.
      try {
        return JSON.parse(texto);
      } catch (e) {
        return {
          ok: false,
          error: 'El servidor no contestó datos. Revisa que la app web esté ' +
                 'publicada como «Cualquier persona».'
        };
      }

    } catch (e) {
      return {
        ok: false,
        error: 'No hay conexión. Conéctate al WiFi de la escuela e inténtalo otra vez.',
        sinRed: true
      };
    }
  },

  // ---- las acciones, una por una ----

  solicitarCodigo(correo)            { return this.llamar('solicitarCodigo', { correo }); },
  verificarCodigo(correo, codigo)    { return this.llamar('verificarCodigo', { correo, codigo }); },
  crearContrasena(correo, codigo, contrasena, usuario) {
    return this.llamar('crearContrasena', { correo, codigo, contrasena, usuario });
  },
  entrar(correo, contrasena)         { return this.llamar('entrar', { correo, contrasena }); },
  yo()                               { return this.llamar('yo', { sesion: this.sesion() }); },
  cambiarContrasena(actual, nueva)   {
    return this.llamar('cambiarContrasena', { sesion: this.sesion(), actual, nueva });
  },
  cambiarUsuario(usuario)            {
    return this.llamar('cambiarUsuario', { sesion: this.sesion(), usuario });
  },
  marcarInstalada()                  { return this.llamar('marcarInstalada', { sesion: this.sesion() }); },
  avisoVisto(aviso)                  { return this.llamar('avisoVisto', { sesion: this.sesion(), aviso }); },
  impresiones()                      { return this.llamar('impresiones', { sesion: this.sesion() }); },
  mandarAImprimir(datos, archivo)    {
    return this.llamar('mandarAImprimir', { sesion: this.sesion(), datos, archivo });
  },
  salir()                            { return this.llamar('salir', { sesion: this.sesion() }); }
};

/**
 * Lee el archivo que escogió el maestro y lo deja en {nombre, mime, base64}.
 *
 * Se manda en base64 dentro del mismo JSON y no como multipart: Apps Script no
 * recibe multipart en un doPost de aplicación web, y partirlo en dos viajes
 * dejaría renglones sin archivo cuando el segundo falle.
 *
 * El base64 crece un tercio sobre el tamaño real, así que 12 MB de archivo son
 * unos 16 MB de texto. Por eso el tope se revisa aquí antes de empezar a subir:
 * esperar dos minutos para que el servidor diga que no cabe es peor que decirlo
 * de inmediato.
 */
const MAX_MB_ARCHIVO = 12;

function leerArchivoComoBase64(input) {
  return leerArchivoDeFile(input && input.files && input.files[0]);
}

/**
 * Lo mismo, pero a partir del archivo YA ESCOGIDO y no del <input>.
 *
 * Hace falta porque la forma de imprimir se vuelve a dibujar cada vez que el
 * maestro cambia «una cara / doble cara» o «para mis grupos / para mí», y al
 * redibujarla nace un <input type=file> nuevo y VACÍO: el archivo que ya había
 * escogido desaparecía sin decir nada y el envío se iba sin él. Ahora el
 * archivo se guarda aparte, en memoria, y esto lo lee de ahí.
 */
function leerArchivoDeFile(f) {
  return new Promise((listo, falla) => {
    if (!f) { listo(null); return; }
    if (f.size > MAX_MB_ARCHIVO * 1024 * 1024) {
      falla(new Error('El archivo pesa más de ' + MAX_MB_ARCHIVO + ' MB. ' +
        'Mándalo en PDF o pártelo en dos.'));
      return;
    }
    const lector = new FileReader();
    lector.onload = () => {
      const t = String(lector.result || '');
      listo({ nombre: f.name, mime: f.type || 'application/octet-stream',
              base64: t.slice(t.indexOf(',') + 1) });
    };
    lector.onerror = () => falla(new Error('No se pudo leer el archivo.'));
    lector.readAsDataURL(f);
  });
}
