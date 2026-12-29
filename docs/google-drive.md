# Conectar o Google Drive

Os arquivos ficam no Drive da conta escolhida, nesta organização:

```
Ecdise / Cliente / PRJ-0012 - Fazenda / Documentos, Contrato, Financeiro, Operacional, Campo, Licenças
Ecdise / Cliente / PRJ-0012 - Fazenda / Operacional / Pendências / Pedido 77
```

As pastas são criadas quando o primeiro arquivo chega. Podem ser renomeadas ou movidas no Drive: o sistema continua encontrando.

## 1. Cadastro no Google Cloud (uma vez só)

Entre com a **mesma conta** que vai guardar os arquivos. Os nomes dos menus podem mudar um pouco.

1. Abra https://console.cloud.google.com e crie um projeto chamado `Ecdise`.
2. Em **APIs e serviços → Biblioteca**, procure **Google Drive API** e clique em **Ativar**.
3. Em **APIs e serviços → Tela de permissão OAuth** (Google Auth Platform):
   - Nome do app: `Ecdise`; e-mail de suporte: o seu.
   - Público: **Externo**.
   - Em **Acesso a dados**, adicione somente o escopo `.../auth/drive.file`.
4. Em **Público**, clique em **Publicar app** (status **Em produção**).
   Se ficar em "Teste", a autorização vence em 7 dias e o envio de arquivos para.
5. Em **Clientes → Criar cliente → Aplicativo da Web**:
   - URI de redirecionamento autorizado: `https://ecdise.vercel.app/api/drive/callback`
     (troque pelo endereço do sistema, se for outro; precisa ser idêntico).
6. Guarde o **ID do cliente** e a **Chave secreta**. Não envie a chave por mensagem.

## 2. Variáveis na Vercel

Projeto → **Settings → Environment Variables**, ambiente **Production**:

| Nome | Valor |
|---|---|
| `GOOGLE_CLIENT_ID` | ID do cliente |
| `GOOGLE_CLIENT_SECRET` | Chave secreta |

`CREDENCIAIS_KEY` também precisa existir: é ela que cifra a autorização no banco.
Depois, **Deployments → ⋯ → Redeploy** para as variáveis valerem.

## 3. Conectar

No Ecdise, como Administrador: **Cadastro Base → Arquivos → Conectar Google Drive**, escolha a conta e confirme.

## Se parar de funcionar

O Administrador vê "Google Drive desconectado" no quadro **Para resolver**. Basta clicar em **Reconectar** com a mesma conta.
Acontece quando a autorização é removida em https://myaccount.google.com/permissions, entre outros casos.

## Bom saber

- Excluir um documento no Ecdise manda o arquivo para a **lixeira do Drive**, de onde ainda pode ser recuperado.
- Limite por arquivo: 100 MB.
- Depois que houver arquivos enviados, o sistema não deixa trocar de conta, porque os antigos deixariam de abrir.
