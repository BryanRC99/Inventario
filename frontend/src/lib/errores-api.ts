/**
 * Convierte cualquier error de axios en un mensaje claro para el usuario.
 * Soporta cuerpos de error en Blob (descargas de PDF/Excel) y errores de
 * validación por campo de DRF ({ estado: ["..."] }).
 */
const NOMBRES_CAMPO: Record<string, string> = {
  non_field_errors: 'Datos',
  detail: 'Detalle',
  empresa: 'Empresa',
  empresa_emergente: 'Empresa',
  categoria: 'Categoría',
  nombre: 'Nombre',
  nombres: 'Nombres',
  apellidos: 'Apellidos',
  first_name: 'Nombres',
  last_name: 'Apellidos',
  email: 'Correo electrónico',
  is_active: 'Estado de la cuenta',
  prefijo: 'Prefijo',
  descripcion: 'Descripción',
  requiere_custodio_unico: 'Custodio único',
  ubicacion: 'Ubicación',
  ubicacion_padre: 'Ubicación superior',
  estado: 'Estado',
  search: 'Búsqueda',
  fecha: 'Fecha',
  fecha_inicio: 'Fecha de inicio',
  fecha_fin: 'Fecha de fin',
  fecha_adquisicion: 'Fecha de adquisición',
  fecha_fin_garantia: 'Fin de garantía',
  valor_adquisicion: 'Valor de adquisición',
  proveedor: 'Proveedor',
  ruc: 'RUC',
  contacto: 'Contacto',
  persona: 'Persona',
  custodio: 'Custodio',
  activo: 'Activo',
  activos: 'Activos',
  tipo: 'Tipo',
  costo: 'Costo',
  proximo_mantenimiento: 'Próximo mantenimiento',
  fecha_proximo_mantenimiento: 'Próximo mantenimiento',
  problema: 'Problema',
  motivo_baja: 'Motivo de baja',
  motivo_cambio_estado: 'Motivo del cambio',
  observaciones: 'Observaciones',
  cargo: 'Cargo',
  entregado_por_nombre: 'Entregado por',
  recibido_por_nombre: 'Recibido por',
  area_departamento: 'Área o departamento',
  cedula: 'Cédula',
  documento: 'Documento',
  password: 'Contraseña',
  password_actual: 'Contraseña actual',
  password_nueva: 'Contraseña nueva',
  password_confirmacion: 'Confirmación de contraseña',
  empresas_adicionales: 'Empresas adicionales',
  sin_restriccion_area: 'Acceso completo',
  username: 'Usuario',
  rol: 'Rol',
  area: 'Área',
  archivos: 'Archivos',
  custodia: 'Custodia',
  motivo: 'Motivo',
  codigo_interno: 'Código interno',
  etiqueta_origen: 'Etiqueta de origen',
  numero_serie: 'Número de serie',
  marca: 'Marca',
  modelo: 'Modelo',
  color: 'Color',
  archivo: 'Archivo',
  datos_emergentes: 'Datos del acta',
  fecha_hora: 'Fecha',
}

/** Convierte errores de validación del backend en mensajes breves y legibles. */
function aplanar(data: unknown): string[] {
  if (!data) return []
  if (typeof data === 'string') return [data]
  if (Array.isArray(data)) return data.flatMap(aplanar)
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>
    if ('detail' in obj) return aplanar(obj.detail)
    return Object.entries(obj).flatMap(([campo, valor]) => {
      const etiqueta = NOMBRES_CAMPO[campo] ?? campo.replaceAll('_', ' ')
      return aplanar(valor).map((mensaje) =>
        campo === 'non_field_errors' ? mensaje : `${etiqueta}: ${mensaje}`,
      )
    })
  }
  return []
}

/** Extrae el error HTTP y, si viene adjunto como archivo, intenta leer su JSON. */
export async function mensajeErrorApi(err: unknown, porDefecto: string): Promise<string> {
  const e = err as {
    isAxiosError?: boolean
    code?: string
    response?: { status?: number; data?: unknown }
  }
  if (!e?.response) {
    if (e?.code === 'ECONNABORTED') {
      return 'El servidor tardó demasiado en responder. Inténtalo nuevamente.'
    }
    if (e?.isAxiosError || e?.code === 'ERR_NETWORK') {
      return 'No hay conexión con el servidor. Verifica tu red e inténtalo de nuevo.'
    }
    return porDefecto
  }
  let data = e.response.data
  if (data instanceof Blob) {
    try {
      data = JSON.parse(await data.text())
    } catch {
      data = null
    }
  }
  const mensajes = aplanar(data)
  if (mensajes.length) return mensajes.join(' · ')
  if (e.response.status === 403) return 'No tienes permiso para realizar esta acción.'
  if (e.response.status === 401) return 'Tu sesión expiró. Inicia sesión de nuevo.'
  if (e.response.status === 404) return 'El registro solicitado ya no existe o no está disponible.'
  if (e.response.status === 409) return 'No se pudo completar porque el registro tiene información relacionada.'
  if (e.response.status === 429) return 'Se hicieron demasiadas solicitudes. Espera un momento e inténtalo de nuevo.'
  if (e.response.status && e.response.status >= 500) {
    return 'El servidor tuvo un problema al procesar la solicitud. Inténtalo nuevamente en unos momentos.'
  }
  return porDefecto
}

export interface ErrorCarga {
  tipo: 'red' | '403' | 'error'
  mensaje?: string
}

/** Clasifica una carga fallida para mostrar permisos, conectividad o validación en la página. */
export function clasificarErrorCarga(err: unknown): ErrorCarga {
  const e = err as {
    isAxiosError?: boolean
    code?: string
    response?: { status?: number; data?: unknown }
  }
  if (!e?.response) {
    if (e?.isAxiosError || e?.code === 'ERR_NETWORK') return { tipo: 'red' }
    if (e?.code === 'ECONNABORTED') {
      return { tipo: 'error', mensaje: 'El servidor tardó demasiado en responder. Intente nuevamente.' }
    }
    return { tipo: 'error' }
  }
  const status = e.response.status
  if (status === 403) return { tipo: '403' }
  if (status === 401) return { tipo: 'error', mensaje: 'Su sesión expiró. Inicie sesión nuevamente.' }
  if (status === 404) return { tipo: 'error', mensaje: 'La información solicitada ya no existe o fue movida.' }
  if (status && status >= 500) {
    return { tipo: 'error', mensaje: 'El servidor presentó un problema al procesar la solicitud. Intente nuevamente en unos momentos.' }
  }
  const mensajes = aplanar(e.response.data)
  if (mensajes.length) return { tipo: 'error', mensaje: mensajes.join(' · ') }
  return { tipo: 'error' }
}
