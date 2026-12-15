/** Asignación, reasignación, consulta y cierre de custodias. */

import { useEffect, useState } from 'react'
import { Plus, Pencil, Eye, CheckCircle2, RefreshCw } from 'lucide-react'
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
import { CustodiaDialog } from '@/components/custodia-dialog'
import { CustodiaDetailDialog } from '@/components/custodia-detail-dialog'
import { ActaDialog } from '@/components/acta-dialog'
import { FinalizarCustodiaDialog } from '@/components/finalizar-custodia-dialog'
import {
  listarCustodias,
  crearCustodia,
  actualizarCustodia,
  cerrarCustodia,
  type Custodia,
  type CustodiaInput,
} from '@/api/custodias'
import { listarPersonas, type Persona } from '@/api/personas'
import { listarAreas, type Area } from '@/api/areas'
import { listarUbicaciones, type Ubicacion } from '@/api/ubicaciones'
import { abrirPdfActa, crearActa } from '@/api/actas'
import { SearchInput } from '@/components/search-input'
import { coincide } from '@/lib/normalizar-texto'
import { hoyLocal } from '@/lib/fechas'

export default function CustodiasPage() {
  const [custodias, setCustodias] = useState<Custodia[]>([])
  const [personas, setPersonas] = useState<Persona[]>([])
  const [areas, setAreas] = useState<Area[]>([])
  const [ubicaciones, setUbicaciones] = useState<Ubicacion[]>([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [custodiaEditando, setCustodiaEditando] = useState<Custodia | null>(null)
  const [custodiaParaActa, setCustodiaParaActa] = useState<Custodia | null>(null)
  const [custodiaDetalle, setCustodiaDetalle] = useState<Custodia | null>(null)
  const [custodiaAFinalizar, setCustodiaAFinalizar] = useState<Custodia | null>(null)
  const [reasignandoActivoId, setReasignandoActivoId] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState('')

  const cargarTodo = async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const [custodiasData, personasData, areasData, ubicacionesData] =
        await Promise.all([
          listarCustodias(),
          listarPersonas(),
          listarAreas(),
          listarUbicaciones(),
        ])
      setCustodias(custodiasData)
      setPersonas(personasData)
      setAreas(areasData)
      setUbicaciones(ubicacionesData)
    } catch (err) {
      setErrorCarga(clasificarErrorCarga(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    cargarTodo()
  }, [])

  const custodiasFiltradas = custodias.filter(
    (c) =>
      coincide(c.activo_nombre, busqueda) ||
      coincide(c.activo_codigo, busqueda) ||
      coincide(c.persona_nombre, busqueda) ||
      coincide(c.area_nombre, busqueda),
  )

  const abrirCrear = () => {
    setCustodiaEditando(null)
    setDialogOpen(true)
  }

  const abrirEditar = (custodia: Custodia) => {
    setCustodiaEditando(custodia)
    setDialogOpen(true)
  }

  const handleSubmit = async (payload: CustodiaInput) => {
    const esNueva = !custodiaEditando

    try {
      if (custodiaEditando) {
        await actualizarCustodia(custodiaEditando.id, payload)
        toast.success('Custodia actualizada')
      } else {
        const creada = await crearCustodia(payload)
        toast.success('Custodia creada')

        if (esNueva && creada.persona) {
          setCustodiaParaActa(creada)
        }
      }
      await cargarTodo()
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo guardar la custodia.'))
      throw err
    }
  }

  const handleFinalizar = async (fechaFin: string, ubicacionDestino: string) => {
    if (!custodiaAFinalizar) return
    try {
      await cerrarCustodia(custodiaAFinalizar.id, fechaFin, ubicacionDestino)
      toast.success('Custodia finalizada')
      await cargarTodo()
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo finalizar la custodia'))
      throw err
    }
  }

  const handleReasignar = async (custodia: Custodia) => {
    const hoy = hoyLocal()
    try {
      await cerrarCustodia(custodia.id, hoy)
      toast.success('Custodia anterior cerrada, asigna al nuevo custodio')
      await cargarTodo()
      setCustodiaEditando(null)
      setReasignandoActivoId(custodia.activo)
      setDialogOpen(true)
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo cerrar la custodia actual'))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Custodias</h1>
          <p className="text-sm text-muted-foreground">Historial de asignaciones de activos</p>
        </div>
        <Button size="sm" onClick={abrirCrear}>
          <Plus className="size-3.5" />
          Nueva custodia
        </Button>
      </div>

      <SearchInput
        value={busqueda}
        onChange={setBusqueda}
        placeholder="Buscar por activo o custodio..."
      />

      {errorCarga && <ErrorCarga error={errorCarga} onReintentar={cargarTodo} />}
      <div className={errorCarga ? 'hidden' : 'rounded-md border'}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 text-xs">Activo</TableHead>
              <TableHead className="h-9 text-xs">Custodio</TableHead>
              <TableHead className="h-9 text-xs">Desde</TableHead>
              <TableHead className="h-9 text-xs">Hasta</TableHead>
              <TableHead className="h-9 text-xs">Estado</TableHead>
              <TableHead className="h-9 w-32 text-right text-xs">Acciones</TableHead>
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

            {!loading && custodiasFiltradas.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                  {busqueda
                    ? 'No se encontraron custodias con ese criterio.'
                    : 'No hay custodias todavía.'}
                </TableCell>
              </TableRow>
            )}

            {custodiasFiltradas.map((custodia) => (
              <TableRow key={custodia.id}>
                <TableCell className="py-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground">
                    {custodia.activo_codigo}
                  </span>{' '}
                  {custodia.activo_nombre}
                </TableCell>
                <TableCell className="py-2 text-sm font-medium">
                  {custodia.persona_nombre || custodia.area_nombre}
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {custodia.fecha_inicio}
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {custodia.fecha_fin || '—'}
                </TableCell>
                <TableCell className="py-2">
                  <Badge variant={custodia.activa ? 'default' : 'secondary'} className="text-xs">
                    {custodia.activa ? 'Activa' : 'Finalizada'}
                  </Badge>
                </TableCell>
                <TableCell className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    onClick={() => setCustodiaDetalle(custodia)}
                    title="Ver detalle"
                  >
                    <Eye className="size-3.5" />
                  </Button>
                  {custodia.activa && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => setCustodiaAFinalizar(custodia)}
                        title="Finalizar custodia"
                      >
                        <CheckCircle2 className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => handleReasignar(custodia)}
                        title="Reasignar a otro custodio"
                      >
                        <RefreshCw className="size-3.5" />
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    onClick={() => abrirEditar(custodia)}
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

      <CustodiaDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open) setReasignandoActivoId(null)
        }}
        custodia={custodiaEditando}
        activoInicial={reasignandoActivoId ?? undefined}
        custodias={custodias}
        personas={personas}
        areas={areas}
        onSubmit={handleSubmit}
      />

      <FinalizarCustodiaDialog
        open={!!custodiaAFinalizar}
        onOpenChange={(open) => !open && setCustodiaAFinalizar(null)}
        custodia={custodiaAFinalizar}
        ubicacionActual={custodiaAFinalizar?.activo_ubicacion ?? ''}
        ubicaciones={ubicaciones}
        onConfirm={handleFinalizar}
      />

      <CustodiaDetailDialog
        open={!!custodiaDetalle}
        onOpenChange={(open) => !open && setCustodiaDetalle(null)}
        custodia={custodiaDetalle}
        onActaCreada={cargarTodo}
      />

      {custodiaParaActa && (
        <ActaDialog
          open={!!custodiaParaActa}
          onOpenChange={(open) => !open && setCustodiaParaActa(null)}
          activoId={custodiaParaActa.activo}
          activoNombre={custodiaParaActa.activo_nombre}
          activoCodigo={custodiaParaActa.activo_codigo}
          personaId={custodiaParaActa.persona!}
          personaNombre={custodiaParaActa.persona_nombre!}
          personaEmpresaId={personas.find((p) => p.id === custodiaParaActa.persona)?.empresa ?? null}
          custodiaId={custodiaParaActa.id}
          custodias={custodias}
          onSubmit={async (payload) => {
            const acta = await crearActa(payload)
            toast.success('Acta generada')
            if (acta.pdf) void abrirPdfActa(acta.id)
            await cargarTodo()
          }}
          onSkip={() => setCustodiaParaActa(null)}
        />
      )}
    </div>
  )
}
