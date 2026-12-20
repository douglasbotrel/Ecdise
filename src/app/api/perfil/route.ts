import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { comparePassword, getCurrentUser, hashPassword } from '@/lib/auth'

// Dados do próprio usuário. Perfil, departamento e módulos só o administrador altera.

const CAMPOS = { id: true, nome: true, email: true, cargo: true, telefone: true, role: true, departamento: true }

export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    const usuario = await prisma.usuario.findUnique({ where: { id: user.id }, select: CAMPOS })
    return NextResponse.json({ usuario })
  } catch {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const { nome, telefone, senhaAtual, novaSenha } = await request.json()
    const data: any = {}
    if (nome !== undefined) {
      if (!String(nome).trim()) return NextResponse.json({ error: 'Informe o nome' }, { status: 400 })
      data.nome = String(nome).trim()
    }
    if (telefone !== undefined) data.telefone = String(telefone).trim() || null

    if (novaSenha) {
      const nova = String(novaSenha)
      if (nova.length < 8 || !/[A-Z]/.test(nova) || !/[0-9]/.test(nova)) {
        return NextResponse.json(
          { error: 'A nova senha precisa de pelo menos 8 caracteres, uma letra maiúscula e um número' },
          { status: 400 }
        )
      }
      const atual = await prisma.usuario.findUnique({ where: { id: user.id }, select: { senha: true } })
      if (!atual || !(await comparePassword(String(senhaAtual || ''), atual.senha))) {
        return NextResponse.json({ error: 'Senha atual incorreta' }, { status: 400 })
      }
      data.senha = await hashPassword(nova)
    }

    const usuario = await prisma.usuario.update({ where: { id: user.id }, data, select: CAMPOS })
    await prisma.log.create({
      data: {
        usuarioId: user.id, acao: data.senha ? 'TROCAR_PROPRIA_SENHA' : 'EDITAR_PERFIL',
        entidade: 'Usuario', entidadeId: user.id,
      },
    })
    return NextResponse.json({ usuario })
  } catch (error) {
    console.error('Erro ao atualizar perfil:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
