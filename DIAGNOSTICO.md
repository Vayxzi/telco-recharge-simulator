# Notas de diagnóstico y ejecución

## Qué encontré y qué cambié

Al probar la API con los datos semilla y revisar el código, encontré varios problemas repartidos entre SQLite, la lógica de cobro, validaciones y concurrencia:

- **Tarifa inactiva en llamadas (`RateTariffRepository`):** Al simular 3 minutos de `CALL_MIN` en la línea `50370001111`, cobraba `$1.50` (`$0.50/min`) porque `findByTransactionType` tomaba el primer registro sin filtrar `active = 1`. Agregué ese filtro para que tome la tarifa vigente (`$0.15/min`).
- **Línea sin saldo oculta (`PhoneLineRepository`):** Al consultar `GET /api/customers/2` (Carlos Mejía), la línea `50370005555` no aparecía porque no tiene registro en `line_balances` y la consulta hacía `INNER JOIN`. Lo cambié a `LEFT JOIN` y dejé `balance` en `null` cuando `balance_id` es nulo.
- **Cálculo con `double` y conversión de GB (`ChargeCalculator`, `RechargeService`):** `ChargeCalculator` multiplicaba usando `double` (arrastrando errores de punto flotante) y `RechargeService` convertía `DATA_GB` multiplicando por `1000` en lugar de `1024`. Pasé el cálculo a `BigDecimal` con `RoundingMode.HALF_UP` a escala 2 y cambié `MB_PER_GB` a `1024`.
- **Consumos rechazados sin guardar (`UsageSimulationService`):** Cuando no alcanzaba el saldo (por ejemplo, 6 minutos en `50370003333` que solo tiene `$0.75`), devolvía `REJECTED` con `transactionId = 0` pero no insertaba nada en `usage_transactions`. Ahora se guarda la transacción rechazada con `INSUFFICIENT_BALANCE` y cobro `0.00`, devolviendo el ID real.
- **Montos inválidos y cuentas inactivas (`RechargeRequest`, `SimulateTransactionRequest`, servicios):** La API aceptaba montos `<= 0` y dejaba recargar o consumir en líneas `SUSPENDED` (`50370002222`) o clientes `BLOCKED` (`50370004444`). Agregué `@Positive` en los DTOs (`400 Bad Request`) y validación de estado `ACTIVE` en línea y cliente (`409 Conflict`).
- **Concurrencia y SQLite (`SqliteDataSourceConfig`, `LineOperationLock`):** Al mandar varias recargas al mismo tiempo sobre una línea, se perdían actualizaciones (*lost updates*) y SQLite no tenía `WAL` ni `foreign_keys` habilitadas. Configuré `WAL`, `busy_timeout` (5000 ms) y llaves foráneas en el `DataSource`, y envolví las operaciones de recarga y simulación en `TransactionTemplate` coordinado con un `ReentrantLock` (`LineOperationLock`).
- **Build en Docker desde Windows (`mvnw`, `.gitattributes`):** El script `mvnw` tenía saltos de línea `CRLF` y fallaba en Linux con código `127`. Lo pasé a `LF` y quedó fijado en `.gitattributes`.

## Pruebas

Agregué `src/test/java/com/telco/recharge/web/RegressionAndConcurrencyTest.java` con 5 tests de integración que cubren estos casos, incluyendo 8 recargas concurrentes simultáneas. En total pasan 16 tests:

```bash
./mvnw test
```

En Windows PowerShell:

```powershell
.\mvnw.cmd test
```
## Cómo levantar el servicio y el frontend

El frontend está en HTML, CSS y JS dentro de `src/main/resources/static/` (con CORS habilitado en `CorsConfig` para `/api/**`), así que Spring Boot lo sirve en el mismo puerto sin levantar otro contenedor.

Para iniciar API + interfaz web con Docker:

```bash
docker compose up --build
```

- Interfaz web: `http://localhost:8080`
- API: `http://localhost:8080/api`

Si necesitas reiniciar la base SQLite a los datos semilla originales:

```bash
docker compose down -v && docker compose up --build
```