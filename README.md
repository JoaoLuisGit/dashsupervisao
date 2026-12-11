# DashSupervisao — Dashboard Supervisão Pro para GLPI 11

Dashboard de supervisão por **hierarquia de grupo requerente**: cada usuário vê os chamados abertos pelo seu grupo e por todos os subgrupos abaixo dele.

**Autor:** João Luiz · **Base:** [dashglpi](https://github.com/diberlanda95/dashglpi), de Diogo Berlanda · **Licença:** GPLv3+ (ver `LICENSE`) · **Compatibilidade:** GLPI 11.0.x

> Plugin derivado da estrutura do dashglpi de Diogo Berlanda, adaptado por João Luiz para supervisão por hierarquia de grupo requerente.

---

## Funcionalidades

- **Visão Geral:** Total, Novos, Em andamento, Pendentes, Resolvidos, Fechados, Taxa de conclusão
- **Gráficos:** criação nos últimos 30 dias, top 8 categorias, abertos vs solucionados (6 meses), chamados por pessoa requerente
- **Ranking de Abertura:** pessoas que mais abriram chamados no escopo
- **Chamados do Grupo:** 200 mais recentes, filtros (grupo requerente, pessoa, status, título, período), gráfico personalizável, exportação PDF
- Filtro por grupo da hierarquia, modo claro/escuro, modo TV, atualização a cada 10s (pausa com aba oculta)

## Acesso

Regra única em `inc/access.class.php`:

1. Perfil com **interface padrão** (central). Interface simplificada nunca vê o plugin.
2. Direito **Dashboard Supervisão → Ler** no perfil (Administração → Perfis → aba *Dashboard Supervisão*).

Aplicada no menu, na página (`front/`) e no AJAX (403).

## Escopo dos dados

- **Admin** (Configuração → Atualizar): todos os grupos.
- **Demais:** grupo padrão do usuário (sem padrão → todos os grupos dele) + descendentes.
- O filtro `group_id` só é aceito dentro desse escopo; fora dele não retorna dados.
- Chamado entra no escopo quando um grupo do escopo é **grupo requerente**. Entidades ativas sempre respeitadas.

## Instalação

1. Copie `dashsupervisao/` para `glpi/plugins/`.
2. Configurar → Plug-ins → **Instalar/Atualizar** e **Ativar** (cria o direito e libera Ler para o perfil atual).
3. Marque **Ler** nos perfis desejados e faça logout/login.

## Estrutura

```
dashsupervisao/
├── setup.php               # Registro; aba de perfil; injeta só menu.js globalmente
├── hook.php                # Install/uninstall do direito; menu condicionado ao acesso
├── front/dashboard.php     # Página standalone (view)
├── ajax/dashboard.php      # Router JSON → PluginDashsupervisaoDashboard
├── inc/
│   ├── access.class.php    # PluginDashsupervisaoAccess::canView()
│   ├── profile.class.php   # Direito de perfil + aba em Perfis
│   └── dashboard.class.php # Hierarquia + todas as queries
└── public/                 # Servido em /plugins/dashsupervisao/ (GLPI 11)
    ├── css/style.css
    ├── js/script.js        # Frontend (só na página do plugin)
    ├── js/menu.js          # Global: abre o link em nova aba
    └── vendor/             # Bootstrap, FontAwesome, Chart.js
```

## API AJAX — `ajax/dashboard.php`

| Action | Parâmetros | Resposta |
|---|---|---|
| `dashboard_data` | `group_id` opcional | `{hierarchy, cards_top, cards_bottom, charts}` |
| `tickets_list` | `group_id` opcional | `[{id, title, status, table_status_text, requester_name, requester_group, category, date}]` |
| `ranking_list` / `get_ranking` | `group_id` opcional | `[{name, avatar, grupos_requerentes, tickets, points, color}]` |

Erros: 400 ação inválida · 401 sem sessão · 403 sem acesso · 500 interno (detalhes em `files/_log/dashsupervisao.log`).
