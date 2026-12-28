from datetime import date
from importlib import import_module
from uuid import uuid4

from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from areas.models import Area
from auditoria.models import RegistroAuditoria
from custodia.models import Custodia
from custodia.scoping import custodias_creadas_por_administradores
from custodia.views import CustodiaViewSet
from inventario.models import Activo, Categoria, Ubicacion


class CustodiasCreadasPorAdministradoresTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        suffix = uuid4().hex[:8]
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username=f'sistemas_{suffix}', password='x', rol='admin'
        )
        cls.operador = user_model.objects.create_user(
            username=f'operador_{suffix}', password='x', rol='operador'
        )
        cls.area = Area.objects.create(nombre=f'Sistemas prueba {suffix}')
        cls.ubicacion = Ubicacion.objects.create(nombre=f'Sede prueba {suffix}', tipo='sede')
        cls.categoria = Categoria.objects.create(
            nombre=f'Equipo {suffix}', prefijo=f'E{suffix[:4]}', area=cls.area
        )
        cls.activo = Activo.objects.create(
            codigo_interno=f'X-{suffix}',
            categoria=cls.categoria,
            nombre='Equipo de prueba',
            ubicacion=cls.ubicacion,
            creado_por=cls.admin,
        )
        cls.custodia_admin = Custodia.objects.create(
            activo=cls.activo,
            area=cls.area,
            fecha_inicio=date(2026, 1, 1),
            creado_por=cls.admin,
        )
        cls.custodia_operador = Custodia.objects.create(
            activo=cls.activo,
            area=cls.area,
            fecha_inicio=date(2026, 1, 2),
            creado_por=cls.operador,
        )
        cls.custodia_legacy = Custodia.objects.create(
            activo=cls.activo,
            area=cls.area,
            fecha_inicio=date(2026, 1, 3),
            creado_por=None,
        )

    def test_sistemas_muestra_solo_custodias_creadas_por_admin(self):
        todas = Custodia.objects.all()

        visibles = custodias_creadas_por_administradores(todas)

        self.assertQuerySetEqual(visibles, [self.custodia_admin], transform=lambda row: row)
        self.assertEqual(todas.count(), 3)
        self.assertTrue(Custodia.objects.filter(pk=self.custodia_operador.pk).exists())
        self.assertTrue(Custodia.objects.filter(pk=self.custodia_legacy.pk).exists())

    def test_listado_admin_filtra_por_defecto_y_todos_incluye_historicas(self):
        factory = APIRequestFactory()
        view = CustodiaViewSet.as_view({'get': 'list'})

        request = factory.get('/api/custodia/custodias/')
        force_authenticate(request, user=self.admin)
        por_defecto = view(request)

        request_todos = factory.get('/api/custodia/custodias/?creador=todos')
        force_authenticate(request_todos, user=self.admin)
        todas = view(request_todos)

        self.assertEqual(por_defecto.status_code, 200)
        self.assertEqual(todas.status_code, 200)
        self.assertEqual(len(por_defecto.data), 1)
        self.assertEqual(str(por_defecto.data[0]['id']), str(self.custodia_admin.id))
        self.assertEqual(len(todas.data), 3)

    def test_migracion_recupera_autor_historico_desde_auditoria(self):
        RegistroAuditoria.objects.create(
            usuario=self.admin,
            accion='crear',
            modelo='Custodia',
            objeto_id=str(self.custodia_legacy.pk),
        )
        migracion = import_module(
            'custodia.migrations.0006_recuperar_creador_desde_auditoria'
        )

        with connection.schema_editor() as schema_editor:
            migracion.recuperar_creadores(apps, schema_editor)

        self.custodia_legacy.refresh_from_db()
        self.assertEqual(self.custodia_legacy.creado_por_id, self.admin.pk)
