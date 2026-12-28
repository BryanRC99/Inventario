from datetime import date
from unittest import mock

from django.test import TestCase
from django.template.loader import render_to_string
from rest_framework.test import APIClient

from areas.models import Area
from actas.models import ActaEntrega, ActaEntregaActivo
from custodia.models import Custodia
from empresas.models import Empresa
from inventario.models import Activo, Categoria, Ubicacion
from personas.models import Persona
from usuarios.models import Usuario


class EntregaMultipleTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.empresa = Empresa.objects.create(nombre='Empresa A')
        cls.otra_empresa = Empresa.objects.create(nombre='Empresa B')
        cls.area, _ = Area.objects.get_or_create(nombre='Sistemas')
        cls.usuario = Usuario.objects.create_user(
            'operador_actas', password='test', rol='operador', empresa=cls.empresa, area=cls.area,
        )
        cls.persona = Persona.objects.create(
            nombres='Ana', apellidos='Mora', documento='TEST-ACTA-1', empresa=cls.empresa,
        )
        cls.categoria = Categoria.objects.create(nombre='Equipo prueba', prefijo='TST', area=cls.area)
        cls.ubicacion = Ubicacion.objects.create(nombre='Bodega prueba', tipo='bodega')

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.usuario)
        self.principal = self.crear_activo('TST-001', self.empresa)
        self.secundario = self.crear_activo('TST-002', self.empresa)
        self.ajeno = self.crear_activo('TST-003', self.otra_empresa)
        self.custodia = Custodia.objects.create(
            activo=self.principal,
            persona=self.persona,
            fecha_inicio=date.today(),
            tipo=Custodia.Tipo.PRINCIPAL,
        )

    def crear_activo(self, codigo, empresa):
        return Activo.objects.create(
            codigo_interno=codigo,
            categoria=self.categoria,
            nombre=f'Activo {codigo}',
            ubicacion=self.ubicacion,
            empresa=empresa,
            creado_por=self.usuario,
            area_creador=self.area,
        )

    def payload(self, activos):
        return {
            'activo': str(self.principal.pk),
            'activos': [str(activo.pk) for activo in activos],
            'persona': str(self.persona.pk),
            'custodia': str(self.custodia.pk),
            'fecha': date.today().isoformat(),
            'tipo': 'entrega',
            'entregado_por_nombre': 'Responsable de Sistemas',
            'observaciones': '',
        }

    @mock.patch('actas.serializers.generar_pdf_acta')
    def test_crea_un_acta_y_una_custodia_para_cada_activo(self, generar_pdf):
        response = self.client.post('/api/actas/actas/', self.payload([self.principal, self.secundario]), format='json')

        self.assertEqual(response.status_code, 201, response.data)
        acta = ActaEntrega.objects.get(pk=response.data['id'])
        self.assertEqual(list(acta.activos_documento), [self.principal, self.secundario])
        self.assertEqual(ActaEntregaActivo.objects.filter(acta=acta).count(), 2)
        custodia_extra = Custodia.objects.get(activo=self.secundario, fecha_fin__isnull=True)
        self.assertEqual(custodia_extra.persona, self.persona)
        self.assertEqual(custodia_extra.actas_activos.get(acta=acta).activo, self.secundario)
        self.assertEqual([str(item['id']) for item in response.data['activos_detalle']], [
            str(self.principal.pk), str(self.secundario.pk),
        ])
        html = render_to_string('actas/acta_pdf.html', {'acta': acta, 'logo_uri': None})
        self.assertIn(self.principal.codigo_interno, html)
        self.assertIn(self.secundario.codigo_interno, html)
        consulta_por_custodia = self.client.get(f'/api/actas/actas/?custodia={custodia_extra.pk}')
        self.assertEqual(consulta_por_custodia.status_code, 200)
        self.assertEqual([fila['id'] for fila in consulta_por_custodia.data], [str(acta.pk)])
        generar_pdf.assert_called_once_with(acta)

    @mock.patch('actas.serializers.generar_pdf_acta')
    def test_permite_acta_con_activos_de_empresas_distintas(self, generar_pdf):
        self.usuario.empresas_adicionales.add(self.otra_empresa)
        response = self.client.post('/api/actas/actas/', self.payload([self.principal, self.ajeno]), format='json')

        self.assertEqual(response.status_code, 201, response.data)
        acta = ActaEntrega.objects.get(pk=response.data['id'])
        self.assertEqual(ActaEntregaActivo.objects.filter(acta=acta).count(), 2)
        self.assertTrue(
            Custodia.objects.filter(activo=self.ajeno, persona=self.persona, fecha_fin__isnull=True).exists()
        )
        generar_pdf.assert_called_once_with(acta)

    @mock.patch('actas.serializers.generar_pdf_acta')
    def test_rechaza_activos_repetidos(self, generar_pdf):
        response = self.client.post(
            '/api/actas/actas/',
            self.payload([self.principal, self.secundario, self.secundario]),
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('activos', response.data)
        self.assertEqual(ActaEntrega.objects.count(), 0)
        self.assertEqual(Custodia.objects.filter(fecha_fin__isnull=True).count(), 1)
        generar_pdf.assert_not_called()

    @mock.patch('actas.serializers.generar_pdf_acta')
    def test_rechaza_activo_extra_ya_custodiado_si_es_unico(self, generar_pdf):
        Custodia.objects.create(
            activo=self.secundario,
            persona=self.persona,
            fecha_inicio=date.today(),
            tipo=Custodia.Tipo.PRINCIPAL,
        )
        response = self.client.post('/api/actas/actas/', self.payload([self.principal, self.secundario]), format='json')

        self.assertEqual(response.status_code, 400)
        self.assertIn('activos', response.data)
        self.assertEqual(ActaEntrega.objects.count(), 0)
        self.assertEqual(ActaEntregaActivo.objects.count(), 0)
        generar_pdf.assert_not_called()

    @mock.patch('actas.serializers.generar_pdf_acta', side_effect=RuntimeError('fallo al generar PDF'))
    def test_error_al_generar_pdf_revierte_acta_y_custodia_adicional(self, generar_pdf):
        custodias_antes = Custodia.objects.count()
        with self.assertRaises(RuntimeError):
            self.client.post(
                '/api/actas/actas/', self.payload([self.principal, self.secundario]), format='json',
            )

        self.assertEqual(ActaEntrega.objects.count(), 0)
        self.assertEqual(ActaEntregaActivo.objects.count(), 0)
        self.assertEqual(Custodia.objects.count(), custodias_antes)
        generar_pdf.assert_called_once()

    @mock.patch('actas.serializers.generar_pdf_acta')
    def test_rechaza_mas_de_50_activos(self, generar_pdf):
        activos = [self.principal]
        activos.extend(
            self.crear_activo(f'TST-{numero:03d}', self.empresa)
            for numero in range(10, 60)
        )
        response = self.client.post('/api/actas/actas/', self.payload(activos), format='json')

        self.assertEqual(response.status_code, 400)
        self.assertIn('activos', response.data)
        self.assertEqual(ActaEntrega.objects.count(), 0)
        self.assertEqual(Custodia.objects.filter(fecha_fin__isnull=True).count(), 1)
        generar_pdf.assert_not_called()
