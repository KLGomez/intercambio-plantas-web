# Intercambio de Plantas — Frontend

El módulo TypeScript de Mi lista consume la API por HTTP. La interfaz móvil en React y la apertura de la aplicación sin conexión todavía están pendientes.

## Probar la sincronización

Con Node.js 24, ejecutá `node --test tests/*.test.mjs` desde esta carpeta. Las pruebas usan almacenamiento en memoria y un reloj simulado.

Para probar contra la API real en local, colocá ambos repositorios en carpetas hermanas llamadas `frontend` y `backend`. Desde backend con sus dependencias de desarrollo instaladas ejecutá `python -m pytest tests/test_pilot.py -q -rs`. El servidor temporal usa SQLite y credenciales de prueba. El escenario se omite si falta Node o el cliente.

## Integración pendiente con la pantalla

- Abrir `openList(uid)` y crear `meetingList` con ese almacenamiento y `apiClient`. Usar `VITE_API_BASE_URL` con el sufijo `/v1` y sin barra final.
- Descargar un encuentro con `download(id)`. Al reabrir, consultar `read()` antes de intentar acceder a la red. Agrupar los acuerdos con `sections(state)`.
- Pasar a `mark` el total acumulado. Permitir `undo` durante cinco segundos. Mostrar las marcas pendientes y señalar los conflictos para revisión.
- Usar `connect` para reintentar al recuperar conexión. Si `refreshPending` está activo, falta actualizar la lista. Las marcas ya confirmadas no se vuelven a enviar.
- Al cerrar sesión, detener la sincronización y usar `clear()` antes de cerrar el almacenamiento. Si quedan cambios, solicitar confirmación antes de descartarlos con `clear(true)`.

Falta probar IndexedDB en un navegador y la reapertura en modo avión en un dispositivo.
