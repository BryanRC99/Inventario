import axios from 'axios'
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY, clearStoredSession } from './session'

const API_URL = import.meta.env.VITE_API_URL || '/api'

// Cliente único: centraliza URL base, token de acceso y renovación de sesión.
export const api = axios.create({
  baseURL: API_URL,
})

// Si el access token expiró (401), intenta renovarlo una sola vez
// usando el refresh token antes de rendirse y mandar a login.
// Adjunta el access token a cada petición saliente
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let isRefreshing = false

// El login no renueva credenciales; el resto de respuestas 401 intenta renovar una sola vez.

api.interceptors.response.use(  
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    // Si el 401 viene del propio endpoint de login, es una contraseña
    // incorrecta normal — no una sesión expirada. Dejamos que LoginPage
    // maneje el error tal cual, sin redirigir ni recargar nada.
    const esPeticionDeLogin = originalRequest?.url?.includes('/auth/login/')

    if (
      error.response?.status === 401 &&
      !esPeticionDeLogin &&
      !originalRequest._retry &&
      !isRefreshing
    ) {
      originalRequest._retry = true
      isRefreshing = true

      const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
      if (!refreshToken) {
        isRefreshing = false
        clearStoredSession()
        window.location.href = '/login'
        return Promise.reject(error)
      }

      try {
        const { data } = await axios.post(`${API_URL}/auth/refresh/`, {
          refresh: refreshToken,
        })
        localStorage.setItem(ACCESS_TOKEN_KEY, data.access)
        if (data.refresh) {
          localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh)
        }
        originalRequest.headers.Authorization = `Bearer ${data.access}`
        isRefreshing = false
        return api(originalRequest)
      } catch (refreshError) {
        isRefreshing = false
        clearStoredSession()
        window.location.href = '/login'
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  },
)
