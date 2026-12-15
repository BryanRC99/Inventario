from datetime import date, timedelta
from unittest.mock import patch

from rest_framework.test import APITestCase

from areas.models import Area
from custodia.models import Custodia
from empresas.models import Empresa
from inventario.models import Activo, Categoria, Ubicacion
from personas.models import Persona
from trazabilidad.models import Mantenimiento, Movimiento
from usuarios.models import Usuario


class ControlesIntegridadAltosTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.empresa_a = Empresa.objects.create(nombre='Empresa A')
        cls.empresa_b = Empresa.objects.create(nombre='Empresa B')
        cls.empresa_c = Empresa.objects.create(nombre='Empresa C')
        cls.area, _ = Area.objects.get_or_create(nombre='Sistemas')
        cls.categoria = Categoria.objects.create(nombre='Equipo', prefijo='EQ', area=cls.area)
        cls.ubicacion = Ubicacion.objects.create(nombre='Bodega', tipo='bodega')
        cls.admin = Usuario.objects.create_user('admin_controles', password='x', rol='admin', area=cls.area)
        cls.operador = Usuario.objects.create_user(
            'operador_controles', password='x', rol='operador',
            empresa=cls.empresa_a, area=cls.area, sin_restriccion_area=True,
        )
        cls.operador.empresas_adicionales.set([cls.empresa_b])

    def setUp(self):
        self.client.force_authenticate(self.admin)
        self.activo = Activo.objects.create(
            codigo_interno='EQ-001', categoria=self.categoria, nombre='Equipo',
            ubicacion=self.ubicacion, empresa=self.empresa_a, creado_por=self.admin,
        )
        self.persona = Persona.objects.create(
            nombres='Ana', apellidos='Paz', documento='1700000001', empresa=self.empresa_a,
        )

    def test_empresa_de_activo_no_se_mueve_si_existe_historial_de_custodia(self):
        Custodia.objects.create(activo=self.activo, persona=self.persona, fecha_inicio=date(2026, 1, 1), fecha_fin=date(2026, 1, 2))
        response = self.client.patch(
            f'/api/inventario/activos/{self.activo.pk}/', {'empresa': str(self.empresa_b.pk)}, format='json'
        )
        self.assertEqual(response.status_code, 400)
        response = self.client.patch(
            f'/api/inventario/activos/{self.activo.pk}/', {'empresa': None}, format='json'
        )
        self.assertEqual(response.status_code, 400)
        self.activo.refresh_from_db()
        self.assertEqual(self.activo.empresa_id, self.empresa_a.pk)

    def test_operador_puede_mover_activo_a_empresa_asignada_y_deja_movimiento(self):
        self.client.force_authenticate(self.operador)
        response = self.client.patch(
            f'/api/inventario/activos/{self.activo.pk}/',
            {'empresa': str(self.empresa_b.pk)}, format='json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.activo.refresh_from_db()
        self.assertEqual(self.activo.empresa_id, self.empresa_b.pk)
        movimiento = Movimiento.objects.get(activo=self.activo, tipo_evento='cambio_empresa')
        self.assertEqual(movimiento.usuario, self.operador)
        self.assertIn('Empresa A → Empresa B', movimiento.observaciones)
        # Al actualizar el listado, el activo queda dentro del alcance de destino del operador.
        listado = self.client.get('/api/inventario/activos/')
        self.assertEqual(listado.status_code, 200, listado.content)
        self.assertIn(str(self.activo.pk), [a['id'] for a in listado.json()['results']])

    def test_operador_no_puede_mover_activo_a_empresa_no_asignada(self):
        self.client.force_authenticate(self.operador)
        response = self.client.patch(
            f'/api/inventario/activos/{self.activo.pk}/',
            {'empresa': str(self.empresa_c.pk)}, format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('empresa', response.json())
        self.activo.refresh_from_db()
        self.assertEqual(self.activo.empresa_id, self.empresa_a.pk)

    def test_operador_no_puede_mover_activo_con_historial_de_custodia(self):
        Custodia.objects.create(
            activo=self.activo, persona=self.persona,
            fecha_inicio=date(2026, 1, 1), fecha_fin=date(2026, 1, 2),
        )
        self.client.force_authenticate(self.operador)
        response = self.client.patch(
            f'/api/inventario/activos/{self.activo.pk}/',
            {'empresa': str(self.empresa_b.pk)}, format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('historial de custodias', str(response.json()))
        self.activo.refresh_from_db()
        self.assertEqual(self.activo.empresa_id, self.empresa_a.pk)
        self.assertFalse(Movimiento.objects.filter(tipo_evento='cambio_empresa').exists())

    def test_empresa_de_persona_no_se_mueve_con_historial_de_custodia(self):
        Custodia.objects.create(activo=self.activo, persona=self.persona, fecha_inicio=date(2026, 1, 1))
        response = self.client.patch(
            f'/api/personas/personas/{self.persona.pk}/', {'empresa': str(self.empresa_b.pk)}, format='json'
        )
        self.assertEqual(response.status_code, 400)
        response = self.client.patch(
            f'/api/personas/personas/{self.persona.pk}/', {'empresa': None}, format='json'
        )
        self.assertEqual(response.status_code, 400)
        self.persona.refresh_from_db()
        self.assertEqual(self.persona.empresa_id, self.empresa_a.pk)

    def test_cuenta_consulta_se_actualiza_si_persona_sin_historial_cambia_de_empresa(self):
        consulta = Usuario.objects.create_user(
            '1700000001', password='x', rol='consulta', empresa=self.empresa_a,
        )
        self.persona.usuario = consulta
        self.persona.save(update_fields=['usuario'])
        response = self.client.patch(
            f'/api/personas/personas/{self.persona.pk}/', {'empresa': str(self.empresa_b.pk)}, format='json'
        )
        self.assertEqual(response.status_code, 200, response.content)
        consulta.refresh_from_db()
        self.assertEqual(consulta.empresa_id, self.empresa_b.pk)

    def test_acta_entrega_requiere_custodia_activa_y_devolucion_custodia_cerrada(self):
        custodia = Custodia.objects.create(activo=self.activo, persona=self.persona, fecha_inicio=date.today())
        base = {
            'activo': str(self.activo.pk), 'persona': str(self.persona.pk), 'custodia': str(custodia.pk),
            'fecha': date.today().isoformat(), 'entregado_por_nombre': 'Sistemas', 'recibido_por_nombre': 'Ana',
        }
        endpoint = '/api/actas/actas/'
        response = self.client.post(endpoint, {**base, 'tipo': 'devolucion'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('custodia', response.json())
        with patch('actas.serializers.generar_pdf_acta'):
            response = self.client.post(endpoint, {**base, 'tipo': 'entrega'}, format='json')
        self.assertEqual(response.status_code, 201, response.content)
        custodia.fecha_fin = date.today()
        custodia.save(update_fields=['fecha_fin'])
        with patch('actas.serializers.generar_pdf_acta'):
            response = self.client.post(endpoint, {**base, 'tipo': 'devolucion'}, format='json')
        self.assertEqual(response.status_code, 201, response.content)

    def test_mantenimiento_rechaza_costo_negativo_y_fecha_programada_anterior(self):
        endpoint = '/api/trazabilidad/mantenimientos/'
        base = {
            'activo': str(self.activo.pk), 'fecha': date.today().isoformat(),
            'descripcion_problema': 'Revisión preventiva',
        }
        response = self.client.post(endpoint, {**base, 'costo': '-0.01'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('costo', response.json())
        response = self.client.post(
            endpoint,
            {**base, 'proxima_fecha_programada': (date.today() - timedelta(days=1)).isoformat()},
            format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('proxima_fecha_programada', response.json())

    def test_mantenimiento_conserva_activo_fecha_y_no_admite_borrado(self):
        otro = Activo.objects.create(
            codigo_interno='EQ-002', categoria=self.categoria, nombre='Otro',
            ubicacion=self.ubicacion, empresa=self.empresa_a, creado_por=self.admin,
        )
        mantenimiento = Mantenimiento.objects.create(
            activo=self.activo, fecha=date.today(), descripcion_problema='Revisión',
        )
        endpoint = f'/api/trazabilidad/mantenimientos/{mantenimiento.pk}/'
        response = self.client.patch(endpoint, {'activo': str(otro.pk)}, format='json')
        self.assertEqual(response.status_code, 400)
        response = self.client.patch(endpoint, {'fecha': (date.today() - timedelta(days=1)).isoformat()}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.delete(endpoint).status_code, 405)

