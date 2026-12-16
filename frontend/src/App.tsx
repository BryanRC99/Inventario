import { Routes, Route } from 'react-router-dom'
import LoginPage from './pages/LoginPage'
import CambiarPasswordObligatorioPage from './pages/CambiarPasswordObligatorioPage'
import DashboardPage from './pages/DashboardPage'
import ActivosPage from './pages/ActivosPage'
import CategoriasPage from './pages/CategoriasPage'
import UbicacionesPage from './pages/UbicacionesPage'
import PersonasPage from './pages/PersonasPage'
import CustodiasPage from './pages/CustodiasPage'
import ActasEntregaPage from './pages/ActasEntregaPage'
import ActasEmergentesPage from './pages/ActasEmergentesPage'
import MovimientosPage from './pages/MovimientosPage'
import MantenimientosPage from './pages/MantenimientosPage'
import ProveedoresPage from './pages/ProveedoresPage'
import UsuariosPage from './pages/UsuariosPage'
import AreasPage from './pages/AreasPage'
import EmpresasPage from './pages/EmpresasPage'
import MisActivosPage from './pages/MisActivosPage'
import AuditoriaPage from './pages/AuditoriaPage'
import NoEncontradoPage from './pages/NoEncontradoPage'
import ProtectedRoute from './components/ProtectedRoute'
import { RoleGuard } from './components/admin-route'
import DashboardLayout from './layouts/DashboardLayout'
import { useAuth } from './context/AuthContext'

const NO_CONSULTA = ['admin', 'operador']

function InicioSegunRol() {
  const { usuario } = useAuth()
  return usuario?.rol === 'consulta' ? <MisActivosPage /> : <DashboardPage />
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/cambiar-password-obligatorio"
        element={
          <ProtectedRoute>
            <CambiarPasswordObligatorioPage />
          </ProtectedRoute>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<InicioSegunRol />} />

        <Route path="/mis-activos" element={<MisActivosPage />} />

        <Route
          path="/activos"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <ActivosPage />
            </RoleGuard>
          }
        />
        <Route
          path="/categorias"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <CategoriasPage />
            </RoleGuard>
          }
        />
        <Route
          path="/ubicaciones"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <UbicacionesPage />
            </RoleGuard>
          }
        />
        <Route
          path="/personas"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <PersonasPage />
            </RoleGuard>
          }
        />
        <Route
          path="/custodias"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <CustodiasPage />
            </RoleGuard>
          }
        />
        <Route
          path="/actas-entrega"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <ActasEntregaPage />
            </RoleGuard>
          }
        />
        <Route
          path="/actas-emergentes"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <ActasEmergentesPage />
            </RoleGuard>
          }
        />
        <Route
          path="/movimientos"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <MovimientosPage />
            </RoleGuard>
          }
        />
        <Route
          path="/mantenimientos"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <MantenimientosPage />
            </RoleGuard>
          }
        />
        <Route
          path="/proveedores"
          element={
            <RoleGuard rolesPermitidos={NO_CONSULTA} redirectTo="/mis-activos">
              <ProveedoresPage />
            </RoleGuard>
          }
        />
        <Route
          path="/usuarios"
          element={
            <RoleGuard rolesPermitidos={['admin']} redirectTo="/mis-activos">
              <UsuariosPage />
            </RoleGuard>
          }
        />
        <Route
          path="/areas"
          element={
            <RoleGuard rolesPermitidos={['admin']} redirectTo="/mis-activos">
              <AreasPage />
            </RoleGuard>
          }
        />
        <Route
          path="/empresas"
          element={
            <RoleGuard rolesPermitidos={['admin']} redirectTo="/mis-activos">
              <EmpresasPage />
            </RoleGuard>
          }
        />
        <Route
          path="/auditoria"
          element={
            <RoleGuard rolesPermitidos={['admin']} redirectTo="/mis-activos">
              <AuditoriaPage />
            </RoleGuard>
          }
        />

        {/* Cualquier otra dirección: 404 dentro del layout (conserva el menú). */}
        <Route path="*" element={<NoEncontradoPage />} />
      </Route>
    </Routes>
  )
}

export default App
