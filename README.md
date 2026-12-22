# TENNOVA CHALLENGE · Como pôr o site no ar

Este guia é para quem nunca publicou um site. Demora cerca de **30 minutos** e não custa nada para começar.

O que vais usar:
- **Supabase** (supabase.com): guarda as contas, os jogos e as fotografias. É gratuito no início.
- **Netlify** (netlify.com): mostra o site na internet. Também é gratuito. Só tens de arrastar uma pasta.

```
tennova-challenge/
├── supabase/schema.sql   ← base de dados e regras de segurança (colar no Supabase)
└── web/                  ← o site (é esta pasta que vai para a Netlify)
    ├── config.js         ← o ÚNICO ficheiro que tens de editar
    ├── index.html, app.js, styles.css
    └── privacidade.html  ← modelo da política de privacidade (preenche-o)
```

---

## Passo 1 · Criar a base de dados (Supabase)

1. Vai a **supabase.com**, cria uma conta e carrega em **New project**.
2. Dá-lhe o nome `tennova` e escolhe uma palavra-passe forte (guarda-a). Em **Region**, escolhe **West EU (Ireland)** ou **Central EU (Frankfurt)**, por causa do RGPD.
3. Espera 1 ou 2 minutos até o projeto estar pronto.
4. No menu da esquerda abre **SQL Editor** e carrega em **New query**.
5. Abre o ficheiro `supabase/schema.sql`, copia **tudo**, cola no editor e carrega em **Run**.
   Deve aparecer "Success. No rows returned".

## Passo 2 · Configurar o email de entrada

1. No Supabase abre **Authentication → Sign In / Providers → Email**.
   - **Para o piloto** com os "velhinhos", podes desligar **Confirm email**. Assim as pessoas entram logo, e o treinador continua a aprovar cada conta.
   - O plano gratuito só envia **poucos emails por hora**. Quando abrires o site ao clube todo, liga um serviço de email (por exemplo Resend ou Brevo) em **Authentication → Emails → SMTP Settings**.
2. Faz o Passo 4 primeiro. Depois, em **Authentication → URL Configuration**, cola o endereço do teu site em **Site URL**.

## Passo 3 · Ligar o site à base de dados

1. No Supabase carrega no botão **Connect** no topo, ou abre **Project Settings → API Keys**.
2. Copia o **Project URL** e a **Publishable key** (começa por `sb_publishable_`).
   ⚠️ Nunca uses a **Secret key** (`sb_secret_...`): essa é secreta. Projetos antigos chamam à publishable "anon public", e essa também serve.
3. Abre `web/config.js` com um editor de texto e cola os dois valores:
   ```js
   SUPABASE_URL: 'https://abcdefgh.supabase.co',
   SUPABASE_ANON_KEY: 'sb_publishable_...',
   ```
4. O resto do `config.js` já está preenchido para o Clube da Praia: turmas da Valéria, do Gonçalo (sábado) e do Frank (cada atleta pode escolher mais do que uma), e 2 campos indoor e 2 outdoor.

## Passo 4 · Publicar o site (Netlify)

1. Vai a **app.netlify.com/drop** (podes criar conta com o Google).
2. Arrasta a **pasta `web`** inteira para a página.
3. Em poucos segundos recebes um endereço, por exemplo `https://tennova-xyz.netlify.app`.
4. Para mudar o nome vai a **Site configuration → Change site name** e escreve `tennova-challenge`. O site fica em `https://tennova-challenge.netlify.app`.
   Mais tarde, se comprares um domínio (por exemplo `clubedapraia.app`, cerca de 15 €/ano), podes ligá-lo em **Domain management** e o site passa a ser, por exemplo, `tennova.clubedapraia.app`. O link antigo continua a funcionar.
5. Volta ao Passo 2 e cola este endereço em **Site URL**.

Sempre que mudares algum ficheiro, arrasta outra vez a pasta `web` em **Deploys**.

## Passo 5 · Tornar-te o treinador (administrador)

O site tem duas partes:
- **Atletas:** só entra quem tem conta aprovada pelo treinador. Veem desafios, ranking, torneios, mural e o seu perfil.
- **Treinador / administrador:** a Área do treinador (em Competir) serve para aprovar e suspender contas, tratar denúncias, validar resultados, criar torneios e fazer sorteios. Quem não é administrador não a vê, e a base de dados recusa estas ações mesmo que alguém tente forçá-las.

Para criares a tua conta de administradora (Valéria):
1. Abre o site, carrega em **Entrar no Challenge** e cria a conta com o teu email (`valeriakomar2005@gmail.com`) e uma **palavra-passe escolhida por ti**. Usa pelo menos 10 caracteres e não a reutilizes de outros sites.
2. Vai aparecer "a tua conta está à espera de aprovação". Abre **"Sou treinador / administrador"** e escreve o **código de treinador**. O código aparece no fim, quando corres o `schema.sql` no SQL Editor (coluna `codigo_de_treinador`). Se o perderes, corre `select value from public.app_secrets where key = 'admin_code';`.
3. Entras logo como administradora. Na **Área do treinador**, em **"O meu papel"**, carrega em **"Passar a só observar"**:
   - não apareces no ranking, na escada nem nas listas de jogadores, e ninguém te pode desafiar;
   - o teu Início passa a mostrar o resumo do clube: jogos do mês, contas por aprovar, denúncias, resultados por confirmar e o topo da escada.
   Se um dia quiseres jogar, carrega em "Passar a jogar também".

Se te esqueceres da palavra-passe, carrega em "Esqueci-me da palavra-passe" no site e recebes um email para a mudar.

Para dares acesso a outro treinador, passa-lhe o código. Ele escreve-o em **Perfil → Editar → Sou treinador**.

**Guarda o código como uma palavra-passe** e não o partilhes com atletas. Para o mudares, corre isto no SQL Editor do Supabase:
```sql
update public.app_secrets set value = 'NOVO-CODIGO-SECRETO' where key = 'admin_code';
```

## Passo 6 · Antes de abrir ao clube

- [ ] A política de privacidade (`web/privacidade.html`) já tem os teus contactos. Lê-a uma vez para confirmares que está tudo certo.
- [ ] Testa com 2 ou 3 contas: desafiar, aceitar, registar e confirmar um resultado, e o chat.
- [ ] Cria um torneio de teste e gera o quadro.

---

## Como funciona (para explicares aos atletas)

| Funcionalidade | Regra |
|---|---|
| **Nível** | No registo, o atleta responde a 3 perguntas (há quanto tempo joga, quanto joga por semana, como se sai num jogo) e o site sugere um nível. O treinador vê as respostas e pode acertar o nível ao aprovar a conta. Sobe ou desce em cada jogo conforme o resultado e o nível do adversário (sistema tipo Elo): ganhar a alguém mais forte vale muito, ganhar a alguém mais fraco vale pouco. |
| **Nível provisório** | Nos primeiros 5 jogos o nível mexe quase 3 vezes mais, para quem se pôs no nível errado chegar depressa ao sítio certo. |
| **Pontos** | Vitória +25, derrota +10, primeiro jogo contra alguém +20, jogo com outra turma +20, **jogo com outra divisão +30**, e quem ganha a alguém de uma divisão acima leva **+20 extra**. Quem treina em várias turmas só ganha o bónus de outra turma contra quem não partilha nenhuma. **A partir do 3º jogo com a mesma pessoa em 30 dias, os pontos contam a metade.** |
| **Torneio escada** | Quem entra fica logo acima de todos os que têm nível mais baixo. Podes desafiar quem está até 3 lugares acima; se ganhares, ficas com o lugar dele e os do meio descem um. **Não se pode desafiar a mesma pessoa na escada mais de uma vez em 2 semanas.** **Quem é desafiado tem 5 dias para responder: se não responder, perde o lugar. Recusar não tem penalização.** **2 meses sem jogar = desce 2 lugares.** |
| **Categorias** | Iniciante (até 2,9), Intermédio (3,0+), Competição (4,0+) e Elite (5,0+). Ao criar conta, o atleta escolhe só a categoria (as 3 perguntas sugerem-na); o nível exato fica por trás e a categoria muda sozinha com os resultados. |
| **Resultados** | Um atleta regista e o outro confirma. Só depois contam. Se o outro não confirmar em 48 h, o treinador valida. |
| **Lesões e imprevistos** | Primeiro adia-se (botão "Adiar": muda dia, hora e campo). Se não der, cancela-se marcando "É por lesão": o jogo fica sem efeito e não conta como desistência, e o adversário é convidado a desafiar outra pessoa. Nos torneios não se cancela: adia-se, ou o treinador dá o jogo por W.O. (o adversário avança, sem mexer em nível nem pontos). |
| **Denúncias** | Qualquer resultado confirmado pode ser denunciado. Se o treinador o anular, o nível, os pontos e a escada são repostos. |
| **Open to Play** | Publicas quando estás livre e os atletas com nível parecido (±0.75) recebem uma notificação. |
| **Missões semanais** | 2 jogos, desafiar alguém novo, ganhar 3, jogar contra alguém acima, jogar contra outra divisão e jogar com outra turma. Recomeçam à segunda-feira. |
| **Medalhas** | Primeiro jogo, 10 jogos, 5 vitórias seguidas, 50 jogos, campeão do mês. |
| **Prémios** | **Jogador do ano** (mais jogos confirmados no ano): aula particular grátis. **Sorteio do mês**: pack de bolas entre quem fizer o mínimo de jogos. **Nº1 do ranking no fim da época**: Medalha TENNOVA CHALLENGE. Os prémios mudam-se em `config.js` (`PRIZES`). |
| **Torneios** | O treinador cria o torneio, os atletas inscrevem-se e o quadro é gerado por nível (cabeças de série), com isenções se faltar gente. Quem ganha avança sozinho até à final. |
| **Privacidade** | O email e a data de nascimento nunca aparecem a outros atletas. Num perfil privado os outros só veem nome, turma, nível e ranking. Cada atleta pode apagar a conta. |

## Custos

O plano gratuito do Supabase e da Netlify chega para um clube (centenas de atletas). Há só um cuidado: no plano gratuito, o Supabase **pausa o projeto ao fim de 7 dias sem uso**. Com o clube a usar o site isso não acontece. Se acontecer, entra no Supabase e carrega em "Restore".

## Fase 2 (fica para depois)

- **Reserva de campos**: precisa de o clube concordar em usar o site como agenda oficial dos campos.
- **Torneios com fase de grupos**: por agora os torneios são só eliminatórias até à final.
- Notificações no telemóvel fora do site (push) e app instalável.

## Regulamento numa página

- No site: `tennova-challenge.netlify.app/regulamento.html` (também há um botão em **Competir → Como funciona**).
- Em PDF para imprimir ou mandar por WhatsApp: [`docs/regulamento-tennova-challenge.pdf`](docs/regulamento-tennova-challenge.pdf).
