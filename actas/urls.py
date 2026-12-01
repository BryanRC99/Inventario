from rest_framework.routers import DefaultRouter

from .views import ActaEmergenteViewSet, ActaEntregaViewSet

router = DefaultRouter()
router.register('actas', ActaEntregaViewSet, basename='acta')
router.register('actas-emergentes', ActaEmergenteViewSet, basename='acta-emergente')

urlpatterns = router.urls
