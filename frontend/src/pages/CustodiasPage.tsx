/** Asignación, reasignación, consulta y cierre de custodias. */

import { useCallback, useEffect, useState } from 'react'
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
import { listarEmpresas, type Empresa } from '@/api/empresas'
import { abrirPdfActa, crearActa } from '@/api/actas'
import { SearchInput } from '@/components/search-input'
import { hoyLocal } from '@/lib/fechas'
import { useAuth } from '@/context/AuthContext'

export default function CustodiasPage() {
  const { usuario } = useAuth()
  const [custodias, setCustodias] = useState<Custodia[]>([])
  const [personas, setPersonas] = useState<Persona[]>([])
  const [areas, setAreas] = useState<Area[]>([])
  const [ubicaciones, setUbicaciones] = useState<Ubicacion[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [custodiaEditando, setCustodiaEditando] = useState<Custodia | null>(null)
  const [custodiaParaActa, setCustodiaParaActa] = useState<Custodia | null>(null)
  const [custodiaDetalle, setCustodiaDetalle] = useState<Custodia | null>(null)
  const [custodiaAFinalizar, setCustodiaAFinalizar] = useState<Custodia | null>(null)
  const [reasignandoActivoId, setReasignandoActivoId] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [fTipo, setFTipo] = useState('')
  const [fEstado, setFEstado] = useState('')
  const [fDesde, setFDesde] = useState('')
  const [fHasta, setFHasta] = useState('')
  const [fCreador, setFCreador] = useState<'admin' | 'todos'>('admin')
  const [fEmpresa, setFEmpresa] = useState('')
  const [fPersona, setFPersona] = useState('')
  const [fArea, setFArea] = useState('')

  const cargarTodo = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const [custodiasData, personasData, areasData, ubicacionesData, empresasData] =
        await Promise.all([
          listarCustodias({
            search: busqueda,
            ...(fTipo ? { tipo: fTipo as 'principal' | 'secundario' } : {}),
            ...(fEstado ? { activa: fEstado === 'activa' } : {}),
            fecha_inicio_desde: fDesde,
            fecha_inicio_hasta: fHasta,
            empresa: fEmpresa,
            persona: fPersona,
            area: fArea,
            ...(usuario?.rol === 'admin' ? { creador: fCreador } : {}),
          }),
          listarPersonas(),
          listarAreas(),
          listarUbicaciones(),
          listarEmpresas(),
        ])
      setCustodias(custodiasData)
      setPersonas(personasData)
      setAreas(areasData)
      setUbicaciones(ubicacionesData)
      setEmpresas(empresasData)
    } catch (err) {
      setErrorCarga(clasificarErrorCarga(err))
    } finally {
      setLoading(false)
    }
  }, [busqueda, fTipo, fEstado, fDesde, fHasta, fEmpresa, fPersona, fArea, fCreador, usuario?.rol])

  useEffect(() => {
    const timer = window.setTimeout(() => { void cargarTodo() }, 250)
    return () => window.clearTimeout(timer)
  }, [cargarTodo])

  const custodiasFiltradas = custodias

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

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={busqueda}
          onChange={setBusqueda}
          placeholder="Buscar por activo o custodio..."
        />
        <select aria-label="Filtrar por tipo de custodia" className="h-8 rounded-md border bg-background px-2 text-sm" value={fTipo} onChange={(e) => setFTipo(e.target.value)}>
          <option value="">Todos los tipos</option>
          <option value="principal">Principal</option>
          <option value="secundario">Secundario</option>
        </select>
        <select aria-label="Filtrar por estado" className="h-8 rounded-md border bg-background px-2 text-sm" value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          <option value="activa">Activas</option>
          <option value="finalizada">Finalizadas</option>
        </select>
        <select aria-label="Filtrar por empresa" className="h-8 max-w-48 rounded-md border bg-background px-2 text-sm" value={fEmpresa} onChange={(e) => setFEmpresa(e.target.value)}>
          <option value="">Todas las empresas</option>
          {empresas.map((empresa) => <option key={empresa.id} value={empresa.id}>{empresa.nombre}</option>)}
        </select>
        <select aria-label="Filtrar por persona" className="h-8 max-w-48 rounded-md border bg-background px-2 text-sm" value={fPersona} onChange={(e) => setFPersona(e.target.value)}>
          <option value="">Todas las personas</option>
          {personas.map((persona) => <option key={persona.id} value={persona.id}>{persona.nombre_completo}</option>)}
        </select>
        <select aria-label="Filtrar por área" className="h-8 max-w-48 rounded-md border bg-background px-2 text-sm" value={fArea} onChange={(e) => setFArea(e.target.value)}>
          <option value="">Todas las áreas</option>
          {areas.map((area) => <option key={area.id} value={area.id}>{area.nombre}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Desde
          <input type="date" className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={fDesde} onChange={(e) => setFDesde(e.target.value)} />
        </label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Hasta
          <input type="date" className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={fHasta} onChange={(e) => setFHasta(e.target.value)} />
        </label>
        {usuario?.rol === 'admin' && (
          <select aria-label="Filtrar por creador" className="h-8 rounded-md border bg-background px-2 text-sm" value={fCreador} onChange={(e) => setFCreador(e.target.value as 'admin' | 'todos')}>
            <option value="admin">Sistemas y relacionados</option>
            <option value="todos">Todos los creadores</option>
          </select>
        )}
        {(fTipo || fEstado || fDesde || fHasta || fEmpresa || fPersona || fArea || (usuario?.rol === 'admin' && fCreador !== 'admin')) && (
          <Button size="sm" variant="ghost" onClick={() => { setFTipo(''); setFEstado(''); setFDesde(''); setFHasta(''); setFCreador('admin'); setFEmpresa(''); setFPersona(''); setFArea('') }}>Limpiar filtros</Button>
        )}
      </div>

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
