/** Consulta paginada del historial de movimientos de activos. */

import { useEffect, useState } from 'react'
import { Download, FileSpreadsheet, FileText, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorCarga } from '@/components/error-carga'
import { Button } from '@/components/ui/button'
import { clasificarErrorCarga, type ErrorCarga as ErrorCargaTipo } from '@/lib/errores-api'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  descargarReporteMovimientos,
  listarMovimientos,
  obtenerReporteMovimientos,
  solicitarReporteMovimientos,
  type FormatoReporteMovimientos,
  type Movimiento,
  type ReporteMovimientos,
  type TipoEvento,
} from '@/api/movimientos'
import { SearchInput } from '@/components/search-input'
import { PaginacionTabla } from '@/components/paginacion-tabla'
import { TAMANO_PAGINA_HISTORIAL } from '@/api/paginacion'
import { mensajeErrorApi } from '@/lib/errores-api'
import { useAuth } from '@/context/AuthContext'

const BADGE_POR_EVENTO: Record<TipoEvento, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  creacion: 'outline',
  asignacion: 'default',
  devolucion: 'secondary',
  traslado: 'secondary',
  mantenimiento: 'outline',
  baja: 'destructive',
  cambio_estado: 'secondary',
  cambio_empresa: 'secondary',
  escaneo_validacion: 'outline',
}

const CLAVE_REPORTE_MOVIMIENTOS = 'reporte_movimientos_activo'

export default function MovimientosPage() {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  const [movimientos, setMovimientos] = useState<Movimiento[]>([])
  const [total, setTotal] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [fEvento, setFEvento] = useState('')
  const [fDesde, setFDesde] = useState('')
  const [fHasta, setFHasta] = useState('')
  const [fCreador, setFCreador] = useState<'admin' | 'todos'>('admin')
  const [recarga, setRecarga] = useState(0)
  const [reporte, setReporte] = useState<ReporteMovimientos | null>(null)
  const [solicitandoFormato, setSolicitandoFormato] = useState<FormatoReporteMovimientos | null>(null)
  const [descargando, setDescargando] = useState(false)
  const [errorConsultaReporte, setErrorConsultaReporte] = useState('')

  useEffect(() => {
    let vigente = true
    setLoading(true)
    setErrorCarga(null)
    const timer = window.setTimeout(() => {
      listarMovimientos(pagina, busqueda, {
        ...(fEvento ? { tipo_evento: fEvento as TipoEvento } : {}),
        fecha_desde: fDesde,
        fecha_hasta: fHasta,
        ...(esAdmin ? { creador: fCreador } : {}),
      })
        .then((respuesta) => {
          if (!vigente) return
          setMovimientos(respuesta.results)
          setTotal(respuesta.count)
        })
        .catch((err) => {
          if (vigente) setErrorCarga(clasificarErrorCarga(err))
        })
        .finally(() => {
          if (vigente) setLoading(false)
        })
    }, 250)
    return () => {
      vigente = false
      window.clearTimeout(timer)
    }
  }, [pagina, busqueda, fEvento, fDesde, fHasta, esAdmin, fCreador, recarga])

  useEffect(() => {
    const idGuardado = localStorage.getItem(CLAVE_REPORTE_MOVIMIENTOS)
    if (!idGuardado) return
    let vigente = true
    obtenerReporteMovimientos(idGuardado)
      .then((guardado) => { if (vigente) setReporte(guardado) })
      .catch((err) => {
        if (!vigente) return
        if ((err as { response?: { status?: number } })?.response?.status === 404) {
          localStorage.removeItem(CLAVE_REPORTE_MOVIMIENTOS)
        }
      })
    return () => { vigente = false }
  }, [])

  const reporteId = reporte?.id
  const reporteEstado = reporte?.estado
  useEffect(() => {
    if (!reporteId || reporteEstado === 'listo' || reporteEstado === 'error') return
    let vigente = true
    let consultando = false
    const timer = window.setInterval(async () => {
      if (consultando) return
      consultando = true
      try {
        const actualizado = await obtenerReporteMovimientos(reporteId)
        if (!vigente) return
        setErrorConsultaReporte('')
        if (actualizado.estado === 'listo') toast.success('El reporte está listo para descargar.')
        setReporte((actual) => actual ? { ...actualizado, mensaje: actual.mensaje } : actualizado)
      } catch (err) {
        if (!vigente) return
        const httpStatus = (err as { response?: { status?: number } })?.response?.status
        if (httpStatus === 404 || httpStatus === 410) {
          localStorage.removeItem(CLAVE_REPORTE_MOVIMIENTOS)
          setReporte(null)
          toast.info('El reporte venció y se eliminó. Solicita uno nuevo si todavía lo necesitas.')
        } else {
          setErrorConsultaReporte('No se pudo consultar el avance. El sistema volverá a intentarlo.')
        }
      } finally {
        consultando = false
      }
    }, 2500)
    return () => {
      vigente = false
      window.clearInterval(timer)
    }
  }, [reporteId, reporteEstado])

  const solicitarReporte = async (formato: FormatoReporteMovimientos) => {
    setSolicitandoFormato(formato)
    setReporte(null)
    setErrorConsultaReporte('')
    try {
      const nuevo = await solicitarReporteMovimientos(formato, {
        ...(fEvento ? { tipo_evento: fEvento as TipoEvento } : {}),
        fecha_desde: fDesde,
        fecha_hasta: fHasta,
        search: busqueda.trim(),
        ...(esAdmin ? { creador: fCreador } : {}),
      })
      setReporte(nuevo)
      localStorage.setItem(CLAVE_REPORTE_MOVIMIENTOS, nuevo.id)
      if (nuevo.es_grande) toast.info(nuevo.mensaje || 'El reporte es grande y puede tardar varios minutos.', { duration: 8000 })
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo solicitar el reporte de movimientos.'))
    } finally {
      setSolicitandoFormato(null)
    }
  }

  const descargarReporte = async () => {
    if (!reporte || reporte.estado !== 'listo') return
    setDescargando(true)
    try {
      const archivo = await descargarReporteMovimientos(reporte.id)
      const url = URL.createObjectURL(archivo)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = `reporte_movimientos.${reporte.formato === 'excel' ? 'xlsx' : 'pdf'}`
      enlace.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo descargar el reporte. Solicita uno nuevo.'))
    } finally {
      setDescargando(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Movimientos</h1>
          <p className="text-sm text-muted-foreground">Historial automático de eventos de cada activo</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!!solicitandoFormato || !!reporte && ['pendiente', 'procesando'].includes(reporte.estado)} onClick={() => void solicitarReporte('excel')}>
            {solicitandoFormato === 'excel' ? <LoaderCircle className="size-3.5 animate-spin" /> : <FileSpreadsheet className="size-3.5" />}
            Excel
          </Button>
          <Button size="sm" variant="outline" disabled={!!solicitandoFormato || !!reporte && ['pendiente', 'procesando'].includes(reporte.estado)} onClick={() => void solicitarReporte('pdf')}>
            {solicitandoFormato === 'pdf' ? <LoaderCircle className="size-3.5 animate-spin" /> : <FileText className="size-3.5" />}
            PDF
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={busqueda}
          onChange={(value) => { setBusqueda(value); setPagina(1) }}
          placeholder="Buscar por activo, evento o usuario..."
        />
        <select aria-label="Filtrar por evento" className="h-8 rounded-md border bg-background px-2 text-sm" value={fEvento} onChange={(e) => { setFEvento(e.target.value); setPagina(1) }}>
          <option value="">Todos los eventos</option>
          {Object.entries({ creacion: 'Creación', asignacion: 'Asignación', devolucion: 'Devolución', traslado: 'Traslado', mantenimiento: 'Mantenimiento', baja: 'Baja', cambio_estado: 'Cambio de estado', cambio_empresa: 'Cambio de empresa', escaneo_validacion: 'Escaneo validado' }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {esAdmin && (
          <div className="flex gap-1" role="group" aria-label="Filtrar movimientos por creador">
            <Button size="sm" variant={fCreador === 'admin' ? 'default' : 'outline'} onClick={() => setFCreador('admin')}>
              Sistemas y relacionados
            </Button>
            <Button size="sm" variant={fCreador === 'todos' ? 'default' : 'outline'} onClick={() => setFCreador('todos')}>
              Todos los movimientos
            </Button>
          </div>
        )}
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Desde
          <input type="date" className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={fDesde} onChange={(e) => { setFDesde(e.target.value); setPagina(1) }} />
        </label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Hasta
          <input type="date" className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={fHasta} onChange={(e) => { setFHasta(e.target.value); setPagina(1) }} />
        </label>
        {(fEvento || fDesde || fHasta) && <Button size="sm" variant="ghost" onClick={() => { setFEvento(''); setFDesde(''); setFHasta(''); setPagina(1) }}>Limpiar filtros</Button>}
      </div>

      {reporte && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2" role="status" aria-live="polite">
          <div className="text-sm">
            {reporte.estado === 'pendiente' && <p>Reporte en cola: {reporte.total_registros.toLocaleString('es-EC')} movimientos.</p>}
            {reporte.estado === 'procesando' && (
              <p>{reporte.es_grande ? 'Reporte grande en generación; puede tardar varios minutos.' : 'Generando el reporte.'} ({reporte.total_registros.toLocaleString('es-EC')} movimientos).</p>
            )}
            {reporte.estado === 'listo' && <p>Reporte listo. Incluye {reporte.total_registros.toLocaleString('es-EC')} movimientos.</p>}
            {reporte.estado === 'error' && <p className="text-destructive">{reporte.mensaje_error || 'No se pudo generar el reporte. Solicítalo nuevamente o contacta a Sistemas.'}</p>}
            {reporte.mensaje && ['pendiente', 'procesando'].includes(reporte.estado) && <p className="mt-0.5 text-xs text-muted-foreground">{reporte.mensaje}</p>}
            {errorConsultaReporte && <p className="mt-0.5 text-xs text-destructive">{errorConsultaReporte}</p>}
          </div>
          {reporte.estado === 'listo' && (
            <Button size="sm" onClick={() => void descargarReporte()} disabled={descargando}>
              {descargando ? <LoaderCircle className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              Descargar {reporte.formato === 'excel' ? 'Excel' : 'PDF'}
            </Button>
          )}
        </div>
      )}

      {errorCarga && <ErrorCarga error={errorCarga} onReintentar={() => setRecarga((n) => n + 1)} />}
      <div className={errorCarga ? 'hidden' : 'rounded-md border'}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 text-xs">Fecha</TableHead>
              <TableHead className="h-9 text-xs">Activo</TableHead>
              <TableHead className="h-9 text-xs">Evento</TableHead>
              <TableHead className="h-9 text-xs">Usuario</TableHead>
              <TableHead className="h-9 text-xs">Detalle</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                  Cargando...
                </TableCell>
              </TableRow>
            )}

            {!loading && movimientos.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                  {busqueda
                    ? 'No se encontraron movimientos con ese criterio.'
                    : 'Todavía no hay movimientos registrados.'}
                </TableCell>
              </TableRow>
            )}

            {!loading && movimientos.map((mov) => (
              <TableRow key={mov.id}>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {new Date(mov.fecha_hora).toLocaleString('es-EC', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </TableCell>
                <TableCell className="py-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground">
                    {mov.activo_etiqueta_origen || mov.activo_codigo}
                  </span>{' '}
                  {mov.activo_nombre}
                </TableCell>
                <TableCell className="py-2">
                  <Badge variant={BADGE_POR_EVENTO[mov.tipo_evento]} className="text-xs">
                    {mov.tipo_evento_display}
                  </Badge>
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {mov.usuario_username || '—'}
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {mov.observaciones || '—'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {!loading && !errorCarga && (
        <PaginacionTabla
          pagina={pagina}
          total={total}
          tamanoPagina={TAMANO_PAGINA_HISTORIAL}
          cargando={loading}
          onCambiarPagina={setPagina}
        />
      )}
    </div>
  )
}
