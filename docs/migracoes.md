# Migrações do banco (Prisma)

O build **não roda mais `db push`**. Antes ele rodava `prisma db push --accept-data-loss`,
que podia apagar colunas e dados de todos os clientes a cada push na `main`.

Agora as mudanças de schema viram arquivos em `prisma/migrations/` e são aplicadas com
`prisma migrate deploy`, que só aplica migrações novas e nunca descarta dados sem que
isso esteja escrito no SQL.

No deploy de **produção** da Vercel isso é automático (`scripts/migrar-no-deploy.mjs`,
chamado pelo `npm run build`): primeiro migra o banco, depois publica o código. Se a
migração falhar, o deploy falha e a versão anterior continua no ar. Builds locais e de
Preview não tocam no banco.

> Mudou o `schema.prisma`? O commit **precisa** ter uma pasta nova em `prisma/migrations/`.
> `db push` na sua máquina só altera o banco do seu `.env`, nunca o de produção. Foi o que
> causou o erro dos protocolos em 19/12/2026.

## Uma única vez por banco existente (baseline)

Os bancos atuais já têm as tabelas criadas pelo `db push`. Marque a migração inicial
como aplicada, sem executá-la, em **cada** banco de cliente (e na demo):

```bash
# com DATABASE_URL apontando para o banco do cliente
npx prisma migrate resolve --applied 0_baseline
```

Antes, confira que o banco está igual ao schema da `main` atual:

```bash
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script
```

A saída deve ser vazia (ou só conter diferenças que você entende). Faça backup antes.

## Banco novo (cliente novo)

```bash
npx prisma migrate deploy
```

Cria todas as tabelas a partir das migrações.

## Ao mudar o schema

1. Altere `prisma/schema.prisma`.
2. Em um banco de desenvolvimento (nunca de cliente): `npm run db:migrate -- --name descricao`.
3. Revise o SQL gerado e faça commit da pasta `prisma/migrations/<data>_descricao`.
4. Faça backup. O deploy de produção de cada cliente aplica a migração sozinho. Para aplicar à
   mão (ou antes, na homologação/demo): `npm run db:deploy` com a `DATABASE_URL` dele.
