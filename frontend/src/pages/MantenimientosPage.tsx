/** Consulta y registro del historial de mantenimientos. */

import { useEffect, useState } from 'react'
import { Plus, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorCarga } from '@/components/error-carga'
import { clasificarErrorCarga, mensajeErrorApi, type ErrorCarga as ErrorCargaTipo } from '@/lib/errores-api'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { MantenimientoDialog } from '@/components/mantenimiento-dialog'
import {
  listarMantenimientos,
  crearMantenimiento,
  actualizarMantenimiento,
  type Mantenimiento,
  type MantenimientoInput,
} from '@/api/mantenimientos'
import { listarProveedores, type Proveedor } from '@/api/proveedores'
import { SearchInput } from '@/components/search-input'
import { PaginacionTabla } from '@/components/paginacion-tabla'
import { TAMANO_PAGINA_HISTORIAL } from '@/api/paginacion'

export default function MantenimientosPage() {
  const [mantenimientos, setMantenimientos] = useState<Mantenimiento[]>([])
  const [total, setTotal] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [proveedores, setProveedores] = useState<Proveedor[]>([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [mantenimientoEditando, setMantenimientoEditando] = useState<Mantenimiento | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [fProveedor, setFProveedor] = useState('')
  const [fDesde, setFDesde] = useState('')
  const [fHasta, setFHasta] = useState('')
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    let vigente = true
    setLoading(true)
    setErrorCarga(null)
    const timer = window.setTimeout(() => {
      listarMantenimientos(pagina, busqueda, {
        proveedor: fProveedor,
        fecha_desde: fDesde,
        fecha_hasta: fHasta,
      })
        .then((respuesta) => {
          if (!vigente) return
          setMantenimientos(respuesta.results)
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
  }, [pagina, busqueda, fProveedor, fDesde, fHasta, recarga])

  useEffect(() => {
    let vigente = true
    listarProveedores()
      .then((data) => { if (vigente) setProveedores(data) })
      .catch(async (err) => {
        if (vigente) toast.error(await mensajeErrorApi(err, 'No se pudieron cargar los proveedores.'))
      })
    return () => { vigente = false }
  }, [])

  const abrirCrear = () => {
    setMantenimientoEditando(null)
    setDialogOpen(true)
  }

  const abrirEditar = (mantenimiento: Mantenimiento) => {
    setMantenimientoEditando(mantenimiento)
    setDialogOpen(true)
  }

  const handleSubmit = async (payload: MantenimientoInput) => {
    try {
      if (mantenimientoEditando) {
        await actualizarMantenimiento(mantenimientoEditando.id, payload)
        toast.success('Mantenimiento actualizado')
      } else {
        await crearMantenimiento(payload)
        toast.success('Mantenimiento registrado')
      }
      setRecarga((n) => n + 1)
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo guardar el mantenimiento.'))
      throw err
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Mantenimientos</h1>
          <p className="text-sm text-muted-foreground">Historial de reparaciones y servicio técnico</p>
        </div>
        <Button size="sm" onClick={abrirCrear}>
          <Plus className="size-3.5" />
          Nuevo mantenimiento
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={busqueda}
          onChange={(value) => { setBusqueda(value); setPagina(1) }}
          placeholder="Buscar por activo o problema..."
        />
        <select aria-label="Filtrar por proveedor" className="h-8 max-w-56 rounded-md border bg-background px-2 text-sm" value={fProveedor} onChange={(e) => { setFProveedor(e.target.value); setPagina(1) }}>
          <option value="">Todos los proveedores</option>
          {proveedores.map((proveedor) => <option key={proveedor.id} value={proveedor.id}>{proveedor.nombre}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Desde
          <input type="date" className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={fDesde} onChange={(e) => { setFDesde(e.target.value); setPagina(1) }} />
        </label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Hasta
          <input type="date" className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={fHasta} onChange={(e) => { setFHasta(e.target.value); setPagina(1) }} />
        </label>
        {(fProveedor || fDesde || fHasta) && <Button size="sm" variant="ghost" onClick={() => { setFProveedor(''); setFDesde(''); setFHasta(''); setPagina(1) }}>Limpiar filtros</Button>}
      </div>

      {errorCarga && <ErrorCarga error={errorCarga} onReintentar={() => setRecarga((n) => n + 1)} />}
      <div className={errorCarga ? 'hidden' : 'rounded-md border'}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 text-xs">Activo</TableHead>
              <TableHead className="h-9 text-xs">Problema</TableHead>
              <TableHead className="h-9 text-xs">Fecha</TableHead>
              <TableHead className="h-9 text-xs">Costo</TableHead>
              <TableHead className="h-9 text-xs">Próximo</TableHead>
              <TableHead className="h-9 w-16 text-right text-xs">Acciones</TableHead>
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

            {!loading && mantenimientos.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                  {busqueda
                    ? 'No se encontraron mantenimientos con ese criterio.'
                    : 'No hay mantenimientos registrados.'}
                </TableCell>
              </TableRow>
            )}

            {!loading && mantenimientos.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="py-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground">
                    {m.activo_etiqueta_origen || m.activo_codigo}
                  </span>{' '}
                  {m.activo_nombre}
                </TableCell>
                <TableCell className="py-2 max-w-56 truncate text-sm text-muted-foreground">
                  {m.descripcion_problema}
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">{m.fecha}</TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {m.costo ? `$${m.costo}` : '—'}
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {m.proxima_fecha_programada || '—'}
                </TableCell>
                <TableCell className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    onClick={() => abrirEditar(m)}
                    title="Editar"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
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

      <MantenimientoDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        mantenimiento={mantenimientoEditando}
        proveedores={proveedores}
        onSubmit={handleSubmit}
      />
    </div>
  )
}
