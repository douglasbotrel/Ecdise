import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Política de Privacidade — Ecdise',
  description: 'Como o Ecdise trata os dados e o acesso ao Google Drive.',
}

// Página pública (sem login) exigida pelo Google para publicar o app com acesso ao Drive.
export default function PrivacidadePage() {
  return (
    <main className="min-h-screen bg-white text-gray-800">
      <div className="max-w-2xl mx-auto px-5 py-10 space-y-6 text-[15px] leading-relaxed">
        <header>
          <h1 className="text-2xl font-bold text-gray-900">Política de Privacidade — Ecdise</h1>
          <p className="text-sm text-gray-500 mt-1">Última atualização: dezembro de 2026</p>
        </header>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">O que é o Ecdise</h2>
          <p>
            O Ecdise é um sistema de gestão (ERP/CRM) para consultorias ambientais e de crédito rural.
            Ele é usado por uma equipe interna para organizar clientes, projetos, documentos, prazos e
            financeiro. Não é um serviço aberto ao público.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">Dados que tratamos</h2>
          <p>
            Dados cadastrais e de projetos inseridos pela equipe da consultoria e por seus clientes
            (por exemplo, nome, CPF/CNPJ, dados do imóvel rural e documentos do processo), usados
            exclusivamente para prestar o serviço contratado.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">Integração com o Google Drive</h2>
          <p>
            O administrador pode conectar uma conta Google para guardar os documentos dos projetos no
            Google Drive. O Ecdise solicita somente a permissão <strong>drive.file</strong>, que dá acesso
            apenas aos arquivos e pastas criados pelo próprio Ecdise. O sistema <strong>não lê, não
            lista e não altera</strong> os demais arquivos do seu Drive.
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Os arquivos são organizados em uma pasta “Ecdise”, por cliente e por projeto.</li>
            <li>A credencial de acesso é guardada de forma criptografada e usada apenas para enviar e abrir esses documentos.</li>
            <li>Os dados obtidos do Google não são vendidos, compartilhados com terceiros nem usados para publicidade ou treinamento de modelos de IA.</li>
            <li>O uso das informações recebidas das APIs do Google segue a Política de Dados do Usuário dos Serviços de API do Google, incluindo os requisitos de Uso Limitado.</li>
          </ul>
          <p>
            Para revogar o acesso, remova o Ecdise em{' '}
            <a className="text-green-700 underline" href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
              myaccount.google.com/permissions
            </a>{' '}
            ou desconecte o Drive nas configurações do sistema.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">Compartilhamento e segurança</h2>
          <p>
            Os dados ficam acessíveis apenas a usuários autorizados, por meio de login e perfis de acesso.
            Não compartilhamos dados pessoais com terceiros, salvo quando exigido por lei ou quando
            necessário para o próprio serviço (por exemplo, hospedagem e banco de dados).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">Seus direitos e contato</h2>
          <p>
            Conforme a LGPD (Lei nº 13.709/2018), você pode solicitar acesso, correção ou exclusão dos
            seus dados. Fale com a consultoria responsável ou pelo e-mail{' '}
            <a className="text-green-700 underline" href="mailto:botrel85@gmail.com">botrel85@gmail.com</a>.
          </p>
        </section>
      </div>
    </main>
  )
}
