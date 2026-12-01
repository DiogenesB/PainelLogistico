# Painel Logístico — Simbiose Agro

Sistema de acompanhamento de **expedição** e **recebimento** das filiais: os supervisores lançam os dados e a gestão acompanha prazos, erros e desempenho no painel.

## Estrutura

```
index.html                  → Painel (indicadores, histórico, em andamento, análises)
pages/
  login.html                → Entrada (login obrigatório)
  supervisor.html           → Lançamentos (cadastro, etapas, finalização, importação)
  usuarios.html             → Usuários e filiais (só master)
assets/
  css/  base.css · painel.css · supervisor.css · usuarios.css
  js/   config.js       → tudo que é ajustável (chaves, limite de atraso, categorias de erro…)
        core.js         → cliente Supabase, datas, toasts, modais, CSV, tabela com ordenação/paginação
        auth.js         → sessão, perfil, menu do topo, troca de senha
        dados.js        → regras de negócio (atraso, tempos, datas fora de ordem)
        formularios.js  → campos dos formulários + importação de planilha
        painel.js · supervisor.js · usuarios.js · login.js
supabase/
  migrations/001_perfis_permissoes.sql   → perfis, masters, permissões (RLS), finalização segura
  migrations/002_corrige_fuso_datas.sql  → corrige o fuso das datas antigas (rodar 1 vez)
  functions/admin-usuarios/              → permite ao master criar logins e redefinir senhas pela tela
```

## Perfis de acesso

**Todo usuário com login vê o Painel de todas as filiais** (só leitura). O papel define o que mais ele pode fazer:

| Papel | O que faz |
|---|---|
| **Master** | Edita tudo, de todas as filiais. Lança em qualquer filial e gerencia usuários e filiais. **Pode haver vários.** O sistema não deixa remover o último master. |
| **Supervisor** | Lança e edita os dados **só da própria filial**. No histórico, só altera os campos de erro. |
| **Visualizador** | Só consulta o painel. |

As permissões são garantidas **no banco** (RLS), não só na tela. Mesmo mexendo no navegador, ninguém altera dados de outra filial, e quem não tem login não vê nada.

## Como colocar no ar (uma vez)

1. **Backup.** No Supabase: *Database → Backups*, ou exporte as 4 tabelas em CSV.
2. **Migração 001.** No *SQL Editor*, cole e rode `supabase/migrations/001_perfis_permissoes.sql`. Pode rodar de novo sem problema. Ela:
   - cria `filiais` e `perfis`, com os 16 e-mails atuais já ligados às filiais;
   - troca as regras antigas, que deixavam qualquer pessoa ler sem login, por regras por filial;
   - cria as funções `finalizar_expedicao` / `finalizar_recebimento`, que movem para o histórico numa única transação;
   - adiciona a coluna `categoria_erro` e liga o tempo real.
3. **Defina os masters**, ainda no SQL Editor:
   ```sql
   update public.perfis set papel = 'master', ativo = true, filial = null
   where email in ('seu.email@...', 'outro.master@...');
   ```
4. **Migração 002 (fuso horário).** Rode `002_corrige_fuso_datas.sql` uma vez. A tela antiga gravava a hora sem fuso, e por isso o banco guardava 3h a menos. O script detecta o tipo de cada coluna e corrige. Se rodar de novo, ele não faz nada.
5. **Feche o cadastro público:** *Authentication → Sign In / Providers → Email* → desligue **Allow new users to sign up**. A partir daí, logins só são criados pelo master.
6. **Opcional: criar usuários pela tela.** Publique a função com `supabase functions deploy admin-usuarios`. Sem ela, crie o login em *Authentication → Users → Add user*. Ele aparece em **Usuários → Aguardando liberação**, e o master define o papel e a filial com um clique.
7. **Publique o site** (Vercel/GitHub Pages) como antes.
   ⚠️ O endereço do supervisor mudou: `supervisor-panel.html` → `pages/supervisor.html`. Atualize os favoritos.

## Como os dados entram (fluxo do supervisor)

1. **Cadastrar o pedido.** Só *Pedido* e *Cliente* são obrigatórios. Cliente, cidade e transportadora têm **autocompletar** com o que já foi digitado, para padronizar os nomes. O sistema avisa se o pedido já existe.
2. **Ou importar vários de uma vez.** Use **Importar planilha** com um Excel/CSV exportado do ERP, ou copie as linhas do Excel e cole. O sistema reconhece as colunas pelo nome, mostra a prévia, ignora repetidos e linhas com problema.
3. **Marcar cada etapa na hora em que acontece.** Na lista de andamento, um clique em `Emp · Sep▶ · Sep✓ · OC · Cheg · Carr` grava a **hora atual**. Errou? **Desfazer** no aviso.
4. **Finalizar.** Quando o carregamento é marcado, o botão 🏁 fica verde. Antes de finalizar, aparece um checklist com o que falta e o resultado do prazo.
5. **Erros** têm **categoria** (lista padrão) + descrição. Isso gera o ranking de erros no painel.
6. **Recebimento:** cadastra a nota → **Lançar hoje** (1 clique) → finalizar.

Validações automáticas:
- datas fora de ordem são bloqueadas (ex.: fim da separação antes do início);
- datas no futuro pedem confirmação;
- paletes negativos são recusados.

## Regras dos indicadores (ajustáveis em `config.js`)

- **No prazo:** carregado em até `LIMITE_ATRASO_H` (3h) depois da OC enviada.
- **Atraso transportadora:** chegou mais de 3h depois da OC.
- **Atraso expedição:** a transportadora chegou a tempo, mas o carregamento passou de 3h.
- **Atraso s/ chegada:** passou de 3h, mas falta a hora de chegada para saber de quem foi. Antes, isso era jogado na conta da expedição.
- **Lead time:** do empenho ao carregamento. **T. carregamento:** da chegada ao fim do carregamento.

## Ideias para os próximos passos

- **Integração direta com o ERP:** um script agendado (ou Edge Function) puxa os pedidos empenhados do dia e cria o andamento sozinho. O supervisor só marca as etapas.
- **Leitor de código de barras / QR na NF:** bipar a chave da NF-e preenche NF, cliente e transportadora.
- **Cadastro de transportadoras** com CNPJ, para comparar desempenho sem nomes duplicados.
- **Meta por filial** (% no prazo, taxa de erro) com alerta no painel quando sair da meta.
- **Foto do erro** (avaria, palete tombado) anexada ao registro via Supabase Storage.
- **Notificação** (e-mail/WhatsApp) quando um pedido fica parado numa etapa além do normal.
