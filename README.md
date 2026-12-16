# Sistema de inventario de activos

Aplicación web para registrar y controlar activos de varias empresas, administrar custodias y generar documentos de entrega, devolución y traslado. Incluye un frontend React, una API Django REST y PostgreSQL. La instalación de servidor recomendada usa Docker Compose en Linux Mint.

## Contenido

- [Funciones principales](#funciones-principales)
- [Módulos](#módulos)
- [Roles y alcance de acceso](#roles-y-alcance-de-acceso)
- [Tecnologías](#tecnologías)
- [Instalación en Linux Mint con Docker](#instalación-en-linux-mint-con-docker)
- [Datos persistentes y respaldos](#datos-persistentes-y-respaldos)
- [Comandos de operación](#comandos-de-operación)
- [Actualización desde Git](#actualización-desde-git)
- [Desarrollo local](#desarrollo-local)
- [Solución de problemas](#solución-de-problemas)
- [Documentación relacionada](#documentación-relacionada)

## Funciones principales

- Inventario multiempresa con códigos internos automáticos y etiqueta de origen opcional.
- Registro de categoría, marca, modelo, serie, color, ubicación, proveedor, fecha y valor de adquisición, garantía y especificaciones.
- Importación masiva desde Excel con validación previa; exportación de reportes a Excel y PDF.
- Generación de etiquetas imprimibles usando el código interno o la etiqueta de origen.
- Registro del ciclo de vida del activo, custodias, movimientos, mantenimientos y cambios de estado.
- Actas PDF de entrega, devolución y traslado; una misma acta de entrega puede incluir varios activos.
- Actas emergentes para casos excepcionales. Se generan con datos registrados o manuales, conservan la cabecera habitual y no modifican activos ni custodias.
- Registro de documentos escaneados de actas con acceso autenticado, huella SHA-256 e historial de eliminación lógica.
- Auditoría de acciones de usuarios.
- Restablecimiento administrativo de contraseñas con clave temporal de un solo uso y cambio obligatorio.
- Paginación de listas para evitar cargar todos los registros a la vez.

## Módulos

| Módulo | Para qué sirve |
| --- | --- |
| **Panel** | Resume información operativa visible para la cuenta autenticada. |
| **Activos** | Consulta y administra el inventario, filtros, importación, reportes, etiquetas, cambios de estado y bajas. La eliminación está restringida a administradores y se bloquea cuando existe historial relacionado. |
| **Mis activos** | Permite a las cuentas de consulta revisar los activos que tienen asignados. |
| **Categorías** | Administra tipos de activos, prefijos de código y si requieren custodio único. Cada categoría pertenece a un área. |
| **Ubicaciones** | Mantiene sedes, pisos, oficinas y bodegas, con posibilidad de relacionar ubicaciones padre e hijas. |
| **Personas** | Registra a las personas que pueden recibir activos y, si corresponde, vincula su cuenta de consulta. |
| **Custodias** | Asigna activos a personas o áreas y conserva el historial de inicio y finalización de cada asignación. |
| **Actas de entrega** | Genera y consulta actas vinculadas a custodias, incluidas entregas con varios activos, devoluciones y traslados. Una cuenta administradora ve por defecto las actas creadas por administración y puede ampliar el filtro. |
| **Actas emergentes** | Crea actas independientes para entregas o devoluciones excepcionales. Permite activos registrados o descritos manualmente y campos adicionales. No cambia el inventario ni las custodias; las acciones quedan auditadas. |
| **Movimientos** | Consulta el historial de eventos del activo, como creación, asignación, devolución, traslado, mantenimiento, baja y cambio de empresa. |
| **Mantenimientos** | Registra servicios técnicos, proveedor, fechas, costo, problema, repuestos y próxima fecha programada. |
| **Proveedores** | Administra proveedores asociados a activos y mantenimientos. |
| **Usuarios** | Administra cuentas, roles, área, empresa y empresas adicionales. Solo administración puede entrar a este módulo. También permite restablecer la contraseña de otra cuenta activa: entrega una clave temporal de un solo uso y exige que el usuario defina una nueva al ingresar. |
| **Áreas** | Administra departamentos internos utilizados para organizar responsabilidades y categorías. |
| **Empresas** | Administra las empresas disponibles para clasificar activos y personas. |
| **Auditoría** | Permite a administración revisar quién realizó acciones y consultar datos como usuario, registro e IP. |

## Roles y alcance de acceso

Los permisos se aplican tanto en las pantallas como en la API. Ocultar una pantalla en el frontend no sustituye las validaciones del backend.

### Administrador

- Tiene alcance global sobre las empresas y los activos.
- Administra usuarios, empresas y áreas, y puede eliminar registros cuando las reglas de historial lo permiten.
- Las categorías se organizan por área.
- En las actas de entrega, el listado muestra por defecto las creadas por administradores (Sistemas); puede cambiar el filtro para consultar todas las actas autorizadas.

### Operador

- Puede registrar y actualizar información según sus permisos, empresas asignadas y área.
- Normalmente ve los registros que creó y los relacionados con su área. Si su cuenta tiene habilitada la opción **sin restricción de área**, ve la información permitida de sus empresas sin ese límite por área.
- Las empresas adicionales amplían el alcance únicamente a las empresas que se le asignaron.
- No puede administrar cuentas de usuario ni consultar auditoría.

### Consulta

- Solo puede consultar los activos asignados a la persona vinculada con su usuario y las actas asociadas que tenga permitidas.
- No puede crear, editar ni eliminar información.

> El alcance final de cada cuenta depende de su rol, área, empresa, empresas adicionales, opción de restricción de área y relaciones de custodia. Configura las cuentas desde **Usuarios** y revisa el acceso con una cuenta de cada rol.

## Tecnologías

- **Frontend:** React, TypeScript, Vite, Tailwind CSS y componentes shadcn/ui.
- **Backend:** Python, Django y Django REST Framework.
- **Base de datos:** PostgreSQL 16.
- **Caché y control de intentos de inicio de sesión:** Redis 7. Redis no es el almacenamiento principal del inventario.
- **Servidor de aplicación:** Gunicorn.
- **Servidor web y proxy de API:** Nginx.
- **Contenedores:** Docker Compose.
- **Documentos:** generación de PDF, importación y exportación Excel.

## Instalación en Linux Mint con Docker

### Requisitos

- Linux Mint con Docker Engine y el complemento Docker Compose instalados.
- Git.
- Acceso de red al servidor desde los equipos que usarán la aplicación.

Comprueba Docker:

```bash
docker run hello-world
docker compose version
```

Si Docker requiere `sudo`, vuelve a iniciar sesión después de añadir tu usuario al grupo `docker`.

### Descargar y configurar

```bash
git clone https://github.com/BryanRC99/Inventario.git
cd Inventario
cp .env.example .env
openssl rand -hex 48
```

Genera dos claves distintas y edita `.env`:

```bash
nano .env
```

Configura al menos estos valores:

```dotenv
SECRET_KEY=CLAVE_LARGA_ALEATORIA_PARA_DJANGO
DEBUG=False
ALLOWED_HOSTS=localhost,127.0.0.1,IP_DEL_SERVIDOR

DB_NAME=inventario_db
DB_USER=inventario
DB_PASSWORD=OTRA_CLAVE_LARGA_ALEATORIA

GUNICORN_WORKERS=3
```

`ALLOWED_HOSTS` debe incluir la IP o nombre con el que abrirás la aplicación. Para la instalación que se ha usado en este proyecto, la IP de ejemplo es `192.168.20.41`; cámbiala si el servidor tiene otra dirección. No subas `.env` a Git.

Protege el archivo y levanta los servicios:

```bash
chmod 600 .env
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 backend
```

En el primer arranque, el backend aplica las migraciones y recopila los estáticos. Cuando los servicios estén activos, crea el primer administrador:

```bash
docker compose exec backend python manage.py createsuperuser
```

Abre la aplicación en `http://IP_DEL_SERVIDOR/`. El panel Django está en `http://IP_DEL_SERVIDOR/admin/`.

En la primera configuración, inicia sesión como administrador y crea las empresas, áreas, ubicaciones y categorías necesarias; después crea las cuentas de operadores y consulta. Las categorías deben asignarse al área correspondiente.

### Firewall de ejemplo

Permite el puerto web solo desde la subred local correcta. Para una red `192.168.20.x/24`:

```bash
sudo ufw allow from 192.168.20.0/24 to any port 80 proto tcp
sudo ufw status verbose
```

Usa el rango real de tu red. No publiques la aplicación en Internet sin configurar HTTPS y las reglas de acceso correspondientes.

## Datos persistentes y respaldos

Docker mantiene los datos en volúmenes persistentes:

| Volumen | Contenido |
| --- | --- |
| `postgres_data` | Base de datos PostgreSQL. |
| `media_data` | Archivos multimedia públicos. |
| `private_media_data` | PDFs y escaneos privados de actas. Los escaneos se entregan mediante endpoints que verifican autenticación y permisos. |
| `backups_data` | Archivos ZIP generados por el comando de respaldo de actas. |

Los volúmenes sobreviven a reinicios y actualizaciones normales de contenedores, pero siguen en el disco del mismo equipo. Para protegerse ante una falla del disco, copia los respaldos a otro equipo o almacenamiento externo.

Crear un ZIP de los escaneos de actas y su manifiesto:

```bash
docker compose exec backend python manage.py respaldar_actas
```

Volcar PostgreSQL en un archivo SQL en la carpeta actual del proyecto:

```bash
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > respaldo_inventario.sql
```

Guarda también `.env` de forma segura: contiene secretos necesarios para operar y recuperar la instalación. No lo publiques ni lo adjuntes a reportes.

**No uses `docker compose down -v` para apagar o actualizar la aplicación.** La opción `-v` elimina también los volúmenes de datos.

## Comandos de operación

Ejecuta estos comandos desde la carpeta del proyecto en Linux Mint:

```bash
docker compose ps                         # estado y salud de los contenedores
docker compose logs -f                    # seguir logs de todos los servicios
docker compose logs -f backend            # seguir logs del backend
docker compose logs --tail=100 web        # últimos mensajes de Nginx/frontend
docker compose restart                    # reiniciar servicios
docker compose restart backend            # reiniciar solo el backend
docker compose stop                       # detener sin borrar datos
docker compose start                      # volver a iniciar servicios detenidos
docker compose exec backend python manage.py check  # comprobación Django
```

## Actualización desde Git

Antes de una actualización importante, crea un respaldo reciente de la base y de los archivos. Después:

```bash
cd ~/Documentos/Proyectos_Programacion/Inventario
git status
git pull --ff-only origin main
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 backend
```

El backend aplica las migraciones pendientes al iniciar. Si el cambio solo afecta al frontend, también puedes reconstruir únicamente el servicio web con `docker compose up -d --build web`. No ejecutes `down -v`.

## Desarrollo local

El despliegue Docker es el método recomendado para el servidor. Para trabajar el frontend en modo desarrollo, desde `frontend/`:

```bash
npm ci
npm run dev
```

Para compilar el frontend:

```bash
npm run build
```

Para ejecutar comprobaciones del backend dentro de Docker:

```bash
docker compose exec backend python manage.py check
docker compose exec backend python manage.py test
```

## Solución de problemas

### Un servicio no inicia

```bash
docker compose ps
docker compose logs --tail=200 backend
docker compose logs --tail=200 db
docker compose logs --tail=200 web
```

### La aplicación no abre desde otra computadora

- Confirma la IP del servidor con `hostname -I`.
- Confirma que los contenedores estén activos con `docker compose ps`.
- Revisa que el firewall permita el puerto 80 desde la subred de los clientes.
- Comprueba que la IP utilizada esté incluida en `ALLOWED_HOSTS` y reinicia el backend tras cambiar `.env`.

### El backend no conecta con PostgreSQL

Revisa que `DB_NAME`, `DB_USER` y `DB_PASSWORD` coincidan con los valores configurados en `.env`, y consulta `docker compose logs db` y `docker compose logs backend`.

### Recuperar información

La recuperación depende del tipo de respaldo. Un volcado SQL se restaura en PostgreSQL; los ZIP de actas contienen escaneos y un manifiesto, y los PDFs y demás archivos también deben recuperarse desde el respaldo de sus volúmenes. Prueba la restauración en una instalación separada antes de reemplazar datos de producción.

## Documentación relacionada

- [Guía detallada de despliegue en Linux Mint](DEPLOY_LINUX_MINT.md)
- [Variables de entorno de ejemplo](.env.example)
- [Definición de servicios Docker Compose](compose.yaml)
