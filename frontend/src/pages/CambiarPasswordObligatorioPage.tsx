/** Pantalla obligatoria para definir una contraseña personal tras un restablecimiento. */

import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cambiarPassword } from '@/api/perfil'
import { mensajeErrorApi } from '@/lib/errores-api'
import { useAuth } from '@/context/AuthContext'

export default function CambiarPasswordObligatorioPage() {
  const { logout, usuario } = useAuth()
  const navigate = useNavigate()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (nueva !== confirmacion) {
      setError('La contraseña nueva y su confirmación no coinciden.')
      return
    }
    if (nueva === actual) {
      setError('La contraseña nueva debe ser distinta de la temporal.')
      return
    }

    setEnviando(true)
    try {
      await cambiarPassword({ password_actual: actual, password_nueva: nueva })
      toast.success('Contraseña actualizada. Inicia sesión con la nueva contraseña.')
      logout()
      navigate('/login', { replace: true })
    } catch (err) {
      const mensaje = await mensajeErrorApi(err, 'No se pudo cambiar la contraseña.')
      setError(mensaje)
      toast.error(mensaje)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Define tu nueva contraseña</CardTitle>
          <CardDescription>
            {usuario?.username}, tu administrador restableció el acceso. Cambia la contraseña temporal para continuar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={enviar} className="flex flex-col gap-4">
            {error && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
            <div className="grid gap-2">
              <Label htmlFor="password-temporal">Contraseña temporal</Label>
              <Input id="password-temporal" type="password" value={actual} onChange={(event) => setActual(event.target.value)} autoComplete="current-password" required autoFocus />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password-nueva">Contraseña nueva</Label>
              <Input id="password-nueva" type="password" value={nueva} onChange={(event) => setNueva(event.target.value)} autoComplete="new-password" minLength={8} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password-confirmacion">Confirma la contraseña nueva</Label>
              <Input id="password-confirmacion" type="password" value={confirmacion} onChange={(event) => setConfirmacion(event.target.value)} autoComplete="new-password" minLength={8} required />
            </div>
            <p className="text-xs text-muted-foreground">Al guardar, se cerrarán las sesiones anteriores y tendrás que iniciar sesión con la nueva contraseña.</p>
            <Button type="submit" disabled={enviando}>{enviando ? 'Guardando...' : 'Guardar contraseña'}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
