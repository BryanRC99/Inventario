from rest_framework.routers import DefaultRouter

from .views import MantenimientoViewSet, MovimientoViewSet, ReporteMovimientoViewSet

router = DefaultRouter()
router.register('movimientos', MovimientoViewSet, basename='movimiento')
router.register('reportes-movimientos', ReporteMovimientoViewSet, basename='reporte-movimiento')
router.register('mantenimientos', MantenimientoViewSet, basename='mantenimiento')

urlpatterns = router.urls
