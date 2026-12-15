/** Historial de actas vinculadas a custodias y activos registrados. */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FileText, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorCarga } from '@/components/error-carga'
import { clasificarErrorCarga, mensajeErrorApi, type ErrorCarga as ErrorCargaTipo } from '@/lib/errores-api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { abrirPdfActa, eliminarActa, listarActas, type ActaEntrega, type TipoActa } from '@/api/actas'
import { BotonEscaneos } from '@/components/boton-escaneos'
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog'
import { SearchInput } from '@/components/search-input'
import { coincide } from '@/lib/normalizar-texto'
import { useAuth } from '@/context/AuthContext'

const BADGE_POR_TIPO: Record<TipoActa, 'default' | 'secondary' | 'outline'> = {
  entrega: 'default',
  devolucion: 'secondary',
  traslado: 'outline',
}

type FiltroRespaldo = 'todas' | 'pendientes' | 'respaldadas'

export default function ActasEntregaPage() {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  const [params, setParams] = useSearchParams()
  const filtro: FiltroRespaldo =
    params.get('respaldo') === 'pendientes' ? 'pendientes' : params.get('respaldo') === 'respaldadas' ? 'respaldadas' : 'todas'
  const cambiarFiltro = (nuevo: FiltroRespaldo) => setParams(nuevo === 'todas' ? {} : { respaldo: nuevo }, { replace: true })
  const [actas, setActas] = useState<ActaEntrega[]>([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [actaAEliminar, setActaAEliminar] = useState<ActaEntrega | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [incluirTodas, setIncluirTodas] = useState(false)

  const cargar = useCallback(() => {
    setLoading(true)
    setErrorCarga(null)
    listarActas(esAdmin && incluirTodas)
      .then(setActas)
      .catch((err) => setErrorCarga(clasificarErrorCarga(err)))
      .finally(() => setLoading(false))
  }, [esAdmin, incluirTodas])

  useEffect(() => {
    cargar()
  }, [cargar])

  const actualizarConteo = (actaId: string, cantidad: number) =>
    setActas((prev) => prev.map((a) => (a.id === actaId ? { ...a, escaneos_count: cantidad } : a)))

  const confirmarEliminacion = async () => {
    if (!actaAEliminar) return
    setEliminando(true)
    try {
      await eliminarActa(actaAEliminar.id)
      setActas((prev) => prev.filter((acta) => acta.id !== actaAEliminar.id))
      toast.success('Acta eliminada. Las custodias de los activos se conservaron.')
      setActaAEliminar(null)
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo eliminar el acta.'))
      throw err
    } finally {
      setEliminando(false)
    }
  }

  const pendientes = useMemo(() => actas.filter((a) => a.escaneos_count === 0).length, [actas])

  const actasFiltradas = actas.filter(
    (a) =>
      (filtro === 'todas' || (filtro === 'pendientes' ? a.escaneos_count === 0 : a.escaneos_count > 0)) &&
      (a.activos_detalle.some((activo) => coincide(activo.nombre, busqueda) || coincide(activo.codigo_interno, busqueda) || coincide(activo.etiqueta_origen, busqueda)) ||
        coincide(a.activo_nombre, busqueda) ||
        coincide(a.activo_codigo, busqueda) ||
        coincide(a.persona_nombre, busqueda)),
  )

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Actas de entrega</h1>
        <p className="text-sm text-muted-foreground">
          Historial de documentos generados por asignación de activos
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {esAdmin && (
          <div className="flex gap-1" role="group" aria-label="Filtrar por creador del acta">
            <Button size="sm" variant={!incluirTodas ? 'default' : 'outline'} onClick={() => setIncluirTodas(false)}>
              Sistemas
            </Button>
            <Button size="sm" variant={incluirTodas ? 'default' : 'outline'} onClick={() => setIncluirTodas(true)}>
              Todas las actas
            </Button>
          </div>
        )}
        <SearchInput
          value={busqueda}
          onChange={setBusqueda}
          placeholder="Buscar por activo o custodio..."
        />
        <div className="flex gap-1" role="group" aria-label="Filtrar por respaldo digital">
          {(
            [
              ['todas', `Todas (${actas.length})`],
              ['pendientes', `Pendientes de escaneo (${pendientes})`],
              ['respaldadas', `Respaldadas (${actas.length - pendientes})`],
            ] as const
          ).map(([valor, texto]) => (
            <Button
              key={valor}
              size="sm"
              variant={filtro === valor ? 'default' : 'outline'}
              onClick={() => cambiarFiltro(valor)}
            >
              {texto}
            </Button>
          ))}
        </div>
      </div>

      {errorCarga && <ErrorCarga error={errorCarga} onReintentar={cargar} />}
      <div className={errorCarga ? 'hidden' : 'rounded-md border'}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 text-xs">Activo</TableHead>
              <TableHead className="h-9 text-xs">Custodio</TableHead>
              <TableHead className="h-9 text-xs">Tipo</TableHead>
              <TableHead className="h-9 text-xs">Fecha</TableHead>
              <TableHead className="h-9 text-xs">Respaldo firmado</TableHead>
              <TableHead className="h-9 w-28 text-right text-xs">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                  Cargando...
                </TableCell>
              </TableRow>
            )}

            {!loading && actasFiltradas.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                  {busqueda || filtro !== 'todas'
                    ? 'No se encontraron actas con ese criterio.'
                    : 'Todavía no se ha generado ninguna acta.'}
                </TableCell>
              </TableRow>
            )}

            {actasFiltradas.map((acta) => (
              <TableRow key={acta.id}>
                <TableCell className="py-2 text-sm">
                  <div className="flex flex-col gap-1">
                    {acta.activos_detalle.map((activo) => (
                      <span key={activo.id}>
                        <span className="font-mono text-xs text-muted-foreground">
                          {activo.etiqueta_origen || activo.codigo_interno}
                        </span>{' '}
                        {activo.nombre}
                      </span>
                    ))}
                    {acta.activos_detalle.length > 1 && (
                      <Badge variant="outline" className="w-fit text-[10px]">
                        {acta.activos_detalle.length} activos en esta acta
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="py-2 text-sm font-medium">{acta.persona_nombre}</TableCell>
                <TableCell className="py-2">
                  <Badge variant={BADGE_POR_TIPO[acta.tipo]} className="text-xs">
                    {acta.tipo_display}
                  </Badge>
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">{acta.fecha}</TableCell>
                <TableCell className="py-2">
                  {acta.escaneos_count > 0 ? (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-400"
                    >
                      Respaldada ({acta.escaneos_count})
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-400"
                    >
                      Pendiente de escaneo
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="py-2 text-right">
                  {acta.pdf && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      title="Ver acta generada (PDF para imprimir)"
                      onClick={() => void abrirPdfActa(acta.id)}
                    >
                      <FileText className="size-3.5" />
                    </Button>
                  )}
                  <BotonEscaneos acta={acta} compacto onConteo={actualizarConteo} />
                  {acta.puede_eliminar && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-destructive hover:text-destructive"
                      title="Eliminar acta sin respaldo"
                      aria-label={`Eliminar acta de ${acta.persona_nombre}`}
                      onClick={() => setActaAEliminar(acta)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ConfirmDeleteDialog
        open={!!actaAEliminar}
        onOpenChange={(open) => {
          if (!open && !eliminando) setActaAEliminar(null)
        }}
        titulo="Eliminar acta sin respaldo"
        descripcion={actaAEliminar
          ? `Se eliminará el acta ${actaAEliminar.id.slice(0, 8)} de ${actaAEliminar.persona_nombre} y su PDF generado. Las custodias de los activos no se modificarán.`
          : ''}
        onConfirm={confirmarEliminacion}
        confirmando={eliminando}
      />
    </div>
  )
}
