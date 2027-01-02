# Intercambio de Plantas — Frontend

## Mi lista en el celular

Con Node 24 y pnpm, ejecutá `pnpm install --frozen-lockfile`, `pnpm build` y `pnpm preview`. Abrí la URL de localhost. El service worker se genera al compilar y necesita localhost o HTTPS en la raíz del sitio. Para desarrollo con recarga automática usá `pnpm dev`.

La pantalla inicia una demo local con datos ficticios. Podés filtrar por sentido del intercambio, registrar de a una unidad, deshacer durante cinco segundos y reiniciar el ejemplo. La lista se guarda en IndexedDB. La contraparte simulada guarda su estado en localStorage. La demo no solicita credenciales ni transmite entregas a la API.

Para validar en un celular, abrí primero con señal y esperá a que termine la instalación. Activá el modo avión y volvé a abrir. Marcá un gajo, deshacé, volvé a marcar y recargá. Debería quedar uno de dos pendiente. Al reconectar debe mantenerse la cantidad y desaparecer el aviso de sincronización.

## Probar la sincronización

Con Node.js 24, ejecutá `node --test tests/*.test.mjs` desde esta carpeta. Las pruebas usan almacenamiento en memoria y un reloj simulado.

Para probar contra la API real en local, colocá ambos repositorios en carpetas hermanas llamadas `frontend` y `backend`. Desde backend con sus dependencias de desarrollo instaladas ejecutá `python -m pytest tests/test_pilot.py -q -rs`. El servidor temporal usa SQLite y credenciales de prueba. El escenario se omite si falta Node o el cliente.

## Integración pendiente con cuentas reales

- Abrir `openList(uid)` y crear `meetingList` con ese almacenamiento y `apiClient`. Usar `VITE_API_BASE_URL` con el sufijo `/v1` y sin barra final.
- Descargar un encuentro con `download(id)`. Al reabrir, consultar `read()` antes de intentar acceder a la red. Agrupar los acuerdos con `sections(state)`.
- Pasar a `mark` el total acumulado. Permitir `undo` durante cinco segundos. Mostrar las marcas pendientes y señalar los conflictos para revisión.
- Usar `connect` para reintentar al recuperar conexión. Si `refreshPending` está activo, falta actualizar la lista. Las marcas ya confirmadas no se vuelven a enviar.
- Al cerrar sesión, detener la sincronización y usar `clear()` antes de cerrar el almacenamiento. Si quedan cambios, solicitar confirmación antes de descartarlos con `clear(true)`.

La pantalla Meeting recibe list y meetingId. Montarla por cuenta y encuentro con una clave distinta. No pasar reset fuera de la demo. La verificación física en modo avión sigue pendiente.
