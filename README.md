# Intercambio de Plantas — Frontend

## Mi lista en el celular

Con Node 24 y pnpm, ejecutá `pnpm install --frozen-lockfile`, `pnpm build` y `pnpm preview`. Abrí la URL de localhost. El service worker se genera al compilar y necesita localhost o HTTPS en la raíz del sitio. Para desarrollo con recarga automática usá `pnpm dev`.

Sin VITE_API_BASE_URL, la pantalla inicia una demo local con datos ficticios. Podés filtrar por sentido del intercambio, registrar de a una unidad, deshacer durante cinco segundos y reiniciar el ejemplo. La lista se guarda en IndexedDB. La contraparte simulada guarda su estado en localStorage. La demo no solicita credenciales ni transmite entregas a la API.

Para validar en un celular, abrí primero con señal y esperá a que termine la instalación. Activá el modo avión y volvé a abrir. Marcá un gajo, deshacé, volvé a marcar y recargá. Debería quedar uno de dos pendiente. Al reconectar debe mantenerse la cantidad y desaparecer el aviso de sincronización.

## Probar la sincronización

Con Node.js 24, ejecutá `node --test tests/*.test.mjs` desde esta carpeta. Las pruebas usan almacenamiento en memoria y un reloj simulado.

Para probar contra la API real en local, colocá ambos repositorios en carpetas hermanas llamadas `frontend` y `backend`. Desde backend con sus dependencias de desarrollo instaladas ejecutá `python -m pytest tests/test_pilot.py -q -rs`. El servidor temporal usa SQLite y credenciales de prueba. El escenario se omite si falta Node o el cliente.

## Encuentros y acceso a Mi lista

Copiá .env.example a .env.local y completá únicamente los valores públicos de la app web. Reiniciá Vite o volvé a compilar después de modificar la configuración.

- Con VITE_API_BASE_URL se activa la búsqueda pública por zona. Usá una URL HTTPS terminada en /v1 o HTTP en localhost. El origen web debe coincidir con WEB_ORIGIN en la API.
- Para ingresar, completá VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID y VITE_FIREBASE_APP_ID. El proyecto debe coincidir con FIREBASE_PROJECT_ID del backend. Habilitá Google y Facebook en Firebase Authentication y autorizá el dominio de la web. No incluyas claves privadas ni secretos de proveedores en variables VITE_.
- El SDK web de Firebase se carga desde el CDN oficial. En la compilación con acceso configurado, el service worker guarda sus dos módulos junto con los archivos de la interfaz. Las respuestas privadas de la API quedan fuera de esa caché.
- Al ingresar, la web consulta el perfil. Si la API responde 403, permite intentar crear un alias. Una cuenta suspendida no puede completar el alta. El perfil no concede membresía.
- Para descargar una lista se necesita un acuerdo vigente en un encuentro confirmado. Se guarda un encuentro por API, proyecto y usuario. La lista guardada se puede volver a abrir aunque el encuentro ya no figure entre los tres próximos. Al salir, la aplicación pide confirmación si hay marcas pendientes antes de borrar la lista local.

Para validar el piloto, probá el acceso con dos cuentas distintas del mismo proyecto, verificá que cada una vea sus propios acuerdos y repetí el escenario en modo avión. La prueba automatizada usa credenciales temporales y no abre ventanas de proveedores externos.

## Solicitudes y permisos por grupo

En la vista de encuentros, el primer encuentro de cada grupo integrado muestra el estado de participación. Para consultar un cambio hecho por otra persona, usá **Actualizar mis permisos**. La descarga de una lista requiere membresía aprobada y un encuentro confirmado.

- Para solicitar ingreso hay que aceptar expresamente las reglas. Podés definir `VITE_GROUP_RULES` como un mapa JSON de identificadores a enlaces HTTPS, por ejemplo `{"g":"https://example.org/reglas"}`. Sin enlace, la pantalla indica que se soliciten las reglas a la organización. La aplicación no inventa ni acepta condiciones por el usuario.
- Se puede retirar una solicitud pendiente y volver a enviarla. Una solicitud rechazada o un acceso suspendido o revocado requiere intervención de administración.
- En **Gestionar participantes**, los organizadores aprobados con revisión delegada pueden aprobar, rechazar o suspender. Administración también puede revocar, restablecer accesos y cambiar roles. Solo un organizador puede recibir permiso de revisión. Las decisiones requieren un motivo interno.
- La API vuelve a validar cada permiso y la versión del registro. Ante un conflicto se debe volver a consultar la lista antes de decidir. Las solicitudes y acciones de moderación requieren conexión y no se guardan en la cola de entregas.

La gestión se muestra para los grupos que aparecen en los próximos encuentros de la búsqueda. Todavía no hay un directorio independiente para los grupos sin encuentros publicados.

## Álbum y catálogo

En el modo conectado, ingresá con tu cuenta y abrí **Mi álbum**. Podés compartir una ficha en varios grupos aprobados aunque no tengan un encuentro próximo. Todos usan el mismo inventario. La difusión pública es opcional y requiere aprobación por grupo.

La web prepara fotos JPG, PNG o WebP en memoria, ajusta el lado mayor a 1600 píxeles y envía WebP de hasta 4 MiB. La carga temporal ocupa un espacio durante 15 minutos. Si se corta la conexión después de subir la foto, reintentá desde el mismo formulario. Si lo cerraste, revisá el álbum antes de enviar otra ficha. Las fotos no se guardan en la lista sin conexión.

Desde **Encuentros**, abrí el catálogo de un grupo integrado. La vista pública solo muestra fichas autorizadas. La vista de miembros incluye alias y disponibilidad. Los organizadores pueden revisar fichas ajenas. Reemplazar la imagen requiere una nueva aprobación. Archivar es definitivo y se bloquea si hay reservas.

Para probar ambos repositorios juntos, ejecutá `python -m pytest tests/test_pilot.py -q -rs` desde el backend. La prueba de álbum usa fotos simuladas. Para fotos reales, iniciá la API con el grupo de dependencias photos y configurá el acceso de Firebase. La demo sin API sigue limitada a Mi lista.

## Solicitudes y trueques

En el modo conectado, abrí el catálogo privado de un grupo con un encuentro confirmado. En una ficha de otra persona, elegí **Solicitar intercambio**, seleccioná la fecha y la cantidad y enviá el pedido. La solicitud inicial no reserva unidades. Si se pierde la respuesta, repetir el mismo pedido en la misma sesión de la pantalla de cuenta reutiliza su clave. Tras recargar la web, consultá **Mis trueques** antes de volver a enviar.

En **Mis trueques** podés consultar los pedidos recibidos y enviados. Abrí uno y elegí **Armar propuesta**. Usá **Ofrezco** para elegir fichas propias y **Pido** para elegir las de la otra persona. Un trueque necesita fichas de ambos lados. Una entrega solidaria solo admite fichas de un lado. Se pueden agregar hasta 40 fichas distintas.

Cada contrapropuesta reemplaza la versión anterior y reinicia las aceptaciones. Ambas personas deben aceptar la misma versión para reservar. Usá **Actualizar** para consultar los cambios de la otra persona. Las operaciones de negociación requieren conexión. Una vez confirmada la reserva, podés abrir **Mi lista** para las entregas. Cancelar libera las unidades todavía pendientes.

Para ejecutar el escenario con dos cuentas temporales desde el backend, usá `python -m pytest tests/test_pilot.py -k trade -q -rs`. La prueba usa el cliente de la web, HTTP y SQLite.

## Chat temporal y avisos

En **Mis trueques**, abrí el detalle y elegí **Abrir chat**. Podés escribir hasta 300 caracteres. Si falla un envío, reintentalo sin editar el texto ni salir del chat para conservar la clave del mensaje. La conversación se consulta cada 10 segundos mientras está abierta y la pestaña está visible. El historial se recupera en páginas de 50 mensajes.

El chat se cierra al cancelar o rechazar el acuerdo, al perder acceso o al vencer el plazo que indica la API. El bloqueo se aplica en todos los grupos y conserva las reservas. Desbloquear solo retira el bloqueo propio. Los mensajes y borradores viven en memoria mientras la conversación está abierta. No se guardan en IndexedDB ni se envían en segundo plano.

En **Avisos** podés filtrar por pendientes o ver todo el historial. Los avisos de chat y negociación abren el trueque correspondiente. La lectura se registra al pulsar **Marcar como leído**. El contador y la primera página se actualizan cada 30 segundos con la pestaña visible. Son avisos internos, sin notificaciones del sistema operativo.

Para probar en local, usá los dos repositorios actualizados y ejecutá `python -m pytest tests/test_chat.py tests/test_pilot.py -q -rs` desde el backend. La prueba de trueques también comprueba mensajes, lectura de avisos y bloqueos con dos cuentas temporales.

## Calendario y reconfirmaciones

En el modo conectado, **Calendario** reúne las reservas que requieren respuesta. También se puede llegar desde un aviso de cambio de fecha o desde el detalle de un trueque. Cada acuerdo se confirma por separado. La reserva se conserva mientras se esperan las respuestas. Si una persona rechaza el cambio o vence el plazo, se cancelan las cantidades pendientes sin deshacer entregas ya registradas.

Los organizadores aprobados pueden gestionar las fechas de su grupo aunque todavía no haya encuentros publicados. Administración puede crear grupos y gestionar todos los calendarios. El piloto usa el horario de Buenos Aires (UTC−3). Para un grupo externo se solicita una fuente interna.

- Una fecha nueva se guarda como borrador tentativo salvo que se marquen las opciones de confirmación y publicación.
- La frecuencia permite cargar hasta doce meses desde el último domingo o el segundo sábado del mes. La primera fecha debe coincidir con la regla. Cambiar la frecuencia no modifica encuentros existentes.
- Para reprogramar, ingresá un inicio y un fin nuevos y elegí hasta cuándo se puede responder. Las dos partes deben confirmar nuevamente. La cancelación de un encuentro afecta a todos sus acuerdos abiertos.

Con ambos repositorios actualizados, ejecutá `python -m pytest tests/test_pilot.py -k calendar -q -rs` desde el backend para probar el recorrido con dos cuentas temporales.
