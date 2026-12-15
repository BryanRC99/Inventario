/** Resumen de indicadores calculados dentro del alcance del usuario. */

import { useEffect, useState } from 'react'
import { Boxes, ClipboardList, Wrench, AlertTriangle, FileWarning } from 'lucide-react'
import { Cell, Pie, PieChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { ErrorCarga } from '@/components/error-carga'
import { clasificarErrorCarga, type ErrorCarga as ErrorCargaTipo } from '@/lib/errores-api'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { obtenerDashboard, type DashboardData } from '@/api/dashboard'

const COLORES_ESTADO: Record<string, string> = {
  activo: 'var(--chart-1)',
  en_mantenimiento: 'var(--chart-3)',
  dado_de_baja: 'var(--chart-5)',
  extraviado: 'var(--chart-4)',
}

const chartConfigCategoria = {
  total: { label: 'Activos', color: 'var(--chart-1)' },
} satisfies ChartConfig

const chartConfigUbicacion = {
  total: { label: 'Activos', color: 'var(--chart-2)' },
} satisfies ChartConfig

const chartConfigEstado = {
  total: { label: 'Activos' },
} satisfies ChartConfig

export default function DashboardPage() {
  const { usuario } = useAuth()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)

  const cargar = () => {
    setLoading(true)
    setErrorCarga(null)
    obtenerDashboard()
      .then(setData)
      .catch((err) => setErrorCarga(clasificarErrorCarga(err)))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    cargar()
  }, [])

  const resumen = [
    {
      titulo: 'Activos totales',
      descripcion: 'Equipos registrados en el sistema',
      valor: data?.total_activos ?? '—',
      icon: Boxes,
      barra: 'bg-blue-500',
      icono: 'bg-blue-500/10 text-blue-500',
    },
    {
      titulo: 'Custodias activas',
      descripcion: 'Activos actualmente asignados',
      valor: data?.custodias_activas ?? '—',
      icon: ClipboardList,
      barra: 'bg-emerald-500',
      icono: 'bg-emerald-500/10 text-emerald-500',
    },
    {
      titulo: 'En mantenimiento',
      descripcion: 'Equipos fuera de servicio temporal',
      valor: data?.en_mantenimiento ?? '—',
      icon: Wrench,
      barra: 'bg-amber-500',
      icono: 'bg-amber-500/10 text-amber-500',
    },
    {
      titulo: 'Garantías por vencer',
      descripcion: 'Próximos 30 días',
      valor: data?.garantias_por_vencer ?? '—',
      icon: AlertTriangle,
      barra: 'bg-red-500',
      icono: 'bg-red-500/10 text-red-500',
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Hola, {usuario?.nombre_completo || usuario?.username}
        </h1>
        <p className="text-muted-foreground">Resumen general del inventario</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {resumen.map((item) => (
          <Card key={item.titulo} className="relative overflow-hidden pt-0">
            <div className={`absolute inset-x-0 top-0 h-1 ${item.barra}`} />
            <CardHeader className="flex flex-row items-center justify-between pt-5 pb-0">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {item.titulo}
              </CardTitle>
              <div className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${item.icono}`}>
                <item.icon className="size-4.5" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold tracking-tight">{item.valor}</div>
              <p className="mt-1 text-xs text-muted-foreground">{item.descripcion}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {data && data.actas_sin_escaneo > 0 && usuario?.rol !== 'consulta' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <FileWarning className="size-4.5" />
            </div>
            <div>
              <p className="text-sm font-medium">
                {data.actas_sin_escaneo} acta(s) sin respaldo digital
              </p>
              <p className="text-xs text-muted-foreground">
                Escanea el documento firmado y súbelo para no depender solo del papel.
              </p>
            </div>
          </div>
          <Link
            to="/actas-entrega?respaldo=pendientes"
            className="inline-flex h-8 items-center rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
          >
            Ver pendientes
          </Link>
        </div>
      )}

      {errorCarga && <ErrorCarga error={errorCarga} onReintentar={cargar} />}

      {!loading && data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Activos por categoría</CardTitle>
              <CardDescription>Distribución del inventario por tipo de activo</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={chartConfigCategoria} className="h-64 w-full">
                <BarChart data={data.por_categoria} layout="vertical" margin={{ left: 8 }}>
                  <CartesianGrid horizontal={false} />
                  <XAxis type="number" hide />
                  <YAxis
                    dataKey="categoria"
                    type="category"
                    tickLine={false}
                    axisLine={false}
                    width={90}
                    fontSize={12}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="total" fill="var(--color-total)" radius={4} />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Activos por estado</CardTitle>
              <CardDescription>Estado actual de los equipos</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-center">
              <ChartContainer config={chartConfigEstado} className="h-64 w-full">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent nameKey="label" />} />
                  <Pie
                    data={data.por_estado}
                    dataKey="total"
                    nameKey="label"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={2}
                  >
                    {data.por_estado.map((entry) => (
                      <Cell
                        key={entry.estado}
                        fill={COLORES_ESTADO[entry.estado] ?? 'var(--chart-2)'}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Activos por ubicación</CardTitle>
              <CardDescription>Dónde están concentrados los equipos</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={chartConfigUbicacion} className="h-64 w-full">
                <BarChart data={data.por_ubicacion}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="ubicacion"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis hide />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="total" fill="var(--color-total)" radius={4} />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}