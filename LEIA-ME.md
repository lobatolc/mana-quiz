# Maná Quiz

Plataforma **gratuita** de quiz ao vivo para igrejas, classes da Escola Sabatina, Desbravadores e eventos.
O apresentador projeta as perguntas num telão e cada participante responde pelo próprio celular.

## O que tem

**Painel (`/admin`)**
- Criar, editar, duplicar e excluir quizzes, com capa e imagem em cada pergunta (envio de arquivo ou link).
- 6 tipos de pergunta: múltipla escolha (uma ou várias certas), verdadeiro ou falso, digitar a resposta,
  escala numérica (com margem de acerto), colocar em ordem e enquete.
- Tempo por pergunta (5 s a 4 min) e pontuação normal, em dobro ou sem pontos.
- Avisos de perguntas incompletas antes de jogar.
- Importar e exportar quizzes em arquivo `.json` (para compartilhar com outras igrejas).
- Relatórios de cada jogo: ranking, % de acerto por pergunta, respostas de cada jogador e exportação para planilha (CSV).
- Senha opcional para o painel.

**Telão (`/host`)**
- PIN de 6 dígitos e QR code para entrar.
- Lista de jogadores ao vivo; clique em um nome para remover; trancar a entrada.
- Cronômetro, contador de respostas, gráfico de respostas, placar com quem subiu de posição, pódio com confete.
- Música e efeitos gerados pelo próprio navegador (botão de mudo), tela cheia, atalho **Espaço** para avançar.
- Opções por jogo: mostrar a pergunta no celular, embaralhar perguntas e alternativas, avançar automaticamente.

**Celular (`/`)**
- Entrar com PIN e apelido, responder, ver se acertou, pontos, sequência de acertos e posição.
- Se a tela apagar ou a internet cair, o jogador volta para o jogo sozinho ao reconectar.

**Pontuação:** até 1000 pontos por acerto, com mais pontos para quem responde mais rápido (mínimo 500 se acertar).
Sequência de acertos dá bônus de +100 por acerto seguido (até +500). Perguntas em dobro valem 2×.

## Como rodar no seu computador

1. Instale o **Node.js** (versão 18 ou mais nova) em https://nodejs.org (botão "LTS").
2. Abra o PowerShell nesta pasta e rode uma única vez:
   ```
   npm install
   ```
3. Para iniciar:
   ```
   npm start
   ```
4. Abra `http://localhost:3000/admin` no computador ligado ao projetor.
   O terminal mostra também o endereço da rede (ex.: `http://192.168.0.10:3000`): é esse que os celulares
   usam, conectados no **mesmo Wi-Fi**. O telão já mostra o endereço certo e o QR code.

> Se os celulares não conseguirem entrar, o Firewall do Windows pode estar bloqueando:
> na primeira vez que rodar, permita o acesso do "Node.js" em **redes privadas**.

### Proteger o painel com senha

```
$env:ADMIN_PASSWORD = "sua-senha-aqui"; npm start
```

## Colocar na internet (grátis)

São três serviços gratuitos: **GitHub** (guarda o código), **MongoDB Atlas** (guarda os quizzes)
e **Render** (roda o site).

> Por que o banco de dados? No plano grátis do Render os arquivos são apagados sempre que o site
> "dorme" (15 min sem uso). Com o MongoDB Atlas os quizzes e relatórios ficam guardados para sempre.

### 1. Banco de dados (MongoDB Atlas)

1. Crie uma conta em https://www.mongodb.com/cloud/atlas e um cluster **M0 (Free)**.
2. Em **Database Access**, crie um usuário com senha (anote).
3. Em **Network Access**, adicione o IP `0.0.0.0/0` (o Render não tem IP fixo no plano grátis).
4. Em **Connect → Drivers**, copie o endereço, parecido com
   `mongodb+srv://usuario:SENHA@cluster0.xxxxx.mongodb.net/`, trocando `SENHA` pela senha do usuário.

### 2. Site (Render)

1. Crie uma conta em https://render.com entrando com o GitHub.
2. Clique em **New → Blueprint** e escolha o repositório `mana-quiz`.
   O Render lê o arquivo `render.yaml` e pede duas informações:
   - `ADMIN_PASSWORD`: a senha do painel;
   - `MONGODB_URI`: o endereço copiado do Atlas.
3. Clique em **Apply**. Em alguns minutos o site fica em `https://mana-quiz-xxxx.onrender.com`.

Painel: `https://SEU-SITE.onrender.com/admin` · Jogadores: `https://SEU-SITE.onrender.com`

> No plano gratuito o site "dorme" depois de 15 min sem uso e leva ~1 minuto para acordar:
> abra o painel uns minutos antes do jogo.

### Atualizar o site depois de mudar o código

```
git add -A
git commit -m "Descrição da mudança"
git push
```
O Render publica a nova versão sozinho.

## Onde ficam os dados

- **Sem `MONGODB_URI`:** na pasta `data/` (`quizzes.json` e `reports.json`). Para fazer backup, copie essa pasta.
- **Com `MONGODB_URI`:** no banco `manaquiz` do MongoDB.

## Configurações (variáveis de ambiente)

| Variável         | Padrão   | Para quê                                  |
|------------------|----------|-------------------------------------------|
| `PORT`           | `3000`   | Porta do servidor                         |
| `ADMIN_PASSWORD` | (vazio)  | Senha do painel; vazio = sem senha        |
| `DATA_DIR`       | `./data` | Pasta onde os quizzes e relatórios ficam  |
| `MAX_PLAYERS`    | `500`    | Máximo de jogadores por jogo              |
| `MONGODB_URI`    | (vazio)  | Endereço do MongoDB; vazio = usar arquivos |

## Créditos

- Personagens dos jogadores: estilo **“Adventurer”** de Lisa Wischofsky, licença
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), gerados com [DiceBear](https://www.dicebear.com).
- Arrastar e soltar: [SortableJS](https://github.com/SortableJS/Sortable) (MIT).
