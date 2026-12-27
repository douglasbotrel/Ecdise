import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'crypto'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Iniciando seed do banco de dados Ecdise...')

  // ============================================================
  // TIPOS DE CUSTO (Custos de Campo)
  // ============================================================
  const tiposCusto = [
    { nome: 'Combustível',                categoria: 'campo' },
    { nome: 'Pedágio',                    categoria: 'campo' },
    { nome: 'Estacionamento',             categoria: 'campo' },
    { nome: 'Diária de hotel / pousada',  categoria: 'campo' },
    { nome: 'Café da manhã',              categoria: 'campo' },
    { nome: 'Almoço',                     categoria: 'campo' },
    { nome: 'Jantar',                     categoria: 'campo' },
    { nome: 'Mecânica / Socorro eventual', categoria: 'campo' },
    { nome: 'Material Escritório',        categoria: 'escritorio' },
    { nome: 'Material Vistoria',          categoria: 'campo' },
    { nome: 'Outros',                     categoria: 'geral' },
  ]

  for (const custo of tiposCusto) {
    await prisma.tipoCusto.upsert({
      where:  { nome: custo.nome },
      update: custo,
      create: custo,
    })
  }
  console.log('✅ Tipos de custo criados')

  // ============================================================
  // USUÁRIOS — administradores do sistema
  // ============================================================
  const usuarios = [
    {
      nome:         'Douglas',
      email:        'douglas@ecdise.com',
      cargo:        'Administrador',
      role:         'ADMIN',
      departamento: 'GESTAO_GERAL',
    },
    {
      nome:         'Bruno',
      email:        'bruno@ecdise.com',
      cargo:        'Administrador',
      role:         'ADMIN',
      departamento: 'GESTAO_GERAL',
    },
  ]

  // Nenhuma senha fica no código: cada administrador novo recebe uma sorteada, mostrada só aqui.
  // Quem já existe continua com a senha que tem.
  const novas: string[] = []
  for (const u of usuarios) {
    const existe = await prisma.usuario.findUnique({ where: { email: u.email }, select: { id: true } })
    if (existe) {
      await prisma.usuario.update({ where: { id: existe.id }, data: { nome: u.nome, cargo: u.cargo, ativo: true } })
      continue
    }
    const senha = randomBytes(12).toString('base64url')
    novas.push(`${u.email}  |  ${senha}`)
    await prisma.usuario.create({
      data: {
        nome:         u.nome,
        email:        u.email,
        senha:        await bcrypt.hash(senha, 12),
        cargo:        u.cargo,
        role:         u.role,
        departamento: u.departamento,
        ativo:        true,
      },
    })
  }
  console.log('✅ Usuários criados')

  console.log('\n🎉 Seed concluído!')
  if (novas.length) {
    console.log('\n📋 Senhas provisórias (não aparecem de novo; altere no primeiro acesso):')
    novas.forEach(n => console.log(`   ${n}`))
  }
}

main()
  .catch((e) => {
    console.error('❌ Erro no seed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
